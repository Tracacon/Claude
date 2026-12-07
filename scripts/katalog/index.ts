/**
 * Kartenkatalog aufbauen und aktuell halten.
 *
 * 1. Alle Karten mit Bild aus den Quellen holen (Pokémon: TCGdex, One Piece: OPTCG API)
 * 2. Für neue oder geänderte Karten das Bild laden und einen Fingerabdruck berechnen (Cloudflare Workers AI)
 * 3. Fingerabdrücke im Katalog bei Cloudflare speichern (Vectorize)
 * 4. Selbsttest: verfälschte Kartenbilder im Katalog suchen und die Trefferquote melden
 *
 * Läuft bei GitHub (.github/workflows/kartenkatalog.yml). Lokal:
 *   CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… node scripts/katalog/index.ts [Optionen]
 * Optionen:
 *   --spiele=pokemon,onepiece   welche Kartenspiele
 *   --sprachen=de,en            Sprachen der Pokémon-Karten
 *   --max=50000                 höchstens so viele neue Karten pro Lauf (der nächste Lauf macht weiter)
 *   --selbsttest=300            so viele Testbilder (0 = kein Selbsttest)
 *   --zeitlimit=100             nach so vielen Minuten keine neuen Karten mehr anfangen
 *   --speicher=.katalog/karten.jsonl
 *   --nur-quellen               nur zählen, nichts berechnen (ohne Cloudflare)
 */
import { appendFileSync } from "node:fs";
import { CATALOG_GAMES, CATALOG_LANGS, type CatalogCard } from "../../src/lib/card-catalog.ts";
import { distortImage, distortion, normalizeImage, seededRandom, toDataUri } from "./bild.ts";
import { EMBED_BATCH, createEmbedder } from "./fingerabdruck.ts";
import { fetchWithRetry, mapLimit, onePieceCards, pokemonCards } from "./quellen.ts";
import { evaluate, pickTestCards, report, type TestOutcome } from "./selbsttest.ts";
import { loadStore, planUpdate, saveStore, type StoredCard } from "./speicher.ts";
import { deleteCards, ensureIndex, upsertCards } from "./vectorize.ts";

const CHUNK = 400;
/** Bilder gleichzeitig herunterladen (die Quellen werden von Freiwilligen betrieben) */
const DOWNLOADS = 4;
/** Anfragen an die Bilderkennung gleichzeitig */
const EMBED_PARALLEL = 4;

function option(name: string, fallback: string) {
  const arg = process.argv.find((a) => a.startsWith(`--${name}=`));
  return arg ? arg.slice(name.length + 3) : fallback;
}
const flag = (name: string) => process.argv.includes(`--${name}`);
const list = <T extends string>(value: string, allowed: readonly T[]) => value.split(",").map((s) => s.trim()).filter((s): s is T => (allowed as readonly string[]).includes(s));

const games = list(option("spiele", "pokemon,onepiece"), CATALOG_GAMES);
const langs = list(option("sprachen", "de,en"), CATALOG_LANGS);
/** Ganze Zahl ≥ 0 aus einer Option, sonst der Standardwert */
function count(name: string, fallback: number) {
  const n = Number(option(name, String(fallback)));
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}
const maxNew = count("max", 50000);
const testCount = Math.min(count("selbsttest", 300), 2000);
const deadline = Date.now() + count("zeitlimit", 100) * 60_000;
const storeFile = option("speicher", ".katalog/karten.jsonl");
const dryRun = flag("nur-quellen");

const summary: string[] = [];
const log = (line: string) => {
  console.log(line);
  summary.push(line);
};

async function loadImage(url: string): Promise<Buffer | null> {
  try {
    const res = await fetchWithRetry(url);
    if (!res.ok) return null;
    return await normalizeImage(Buffer.from(await res.arrayBuffer()));
  } catch {
    return null;
  }
}

/** Karten aus allen Quellen; merkt sich, welche Quellen vollständig geladen wurden */
async function collect() {
  const cards: CatalogCard[] = [];
  const complete = new Set<string>();
  if (games.includes("pokemon")) {
    for (const lang of langs) {
      try {
        const found = await pokemonCards(lang);
        cards.push(...found);
        complete.add(`pokemon:${lang}`);
        log(`- Pokémon (${lang}): ${found.length} Karten mit Bild`);
      } catch (e) {
        log(`- Pokémon (${lang}): Quelle nicht erreichbar (${e instanceof Error ? e.message : e})`);
      }
    }
  }
  if (games.includes("onepiece")) {
    try {
      const found = await onePieceCards();
      cards.push(...found.cards);
      if (found.complete && found.cards.length > 0) complete.add("onepiece:en");
      log(`- One Piece (en): ${found.cards.length} Karten mit Bild${found.complete ? "" : " (nicht alle Listen erreichbar)"}`);
    } catch (e) {
      log(`- One Piece: Quelle nicht erreichbar (${e instanceof Error ? e.message : e})`);
    }
  }
  return { cards, complete };
}

async function main() {
  log("## Kartenkatalog");
  log("");
  const { cards, complete } = await collect();
  const store = loadStore(storeFile);
  const { todo, changed, gone } = planUpdate(cards, store);
  // Nur Karten entfernen, deren Quelle vollständig geladen wurde (sonst würde ein Ausfall den Katalog leeren)
  const goneSafe = gone.filter((id) => {
    const c = store.get(id)!;
    return complete.has(`${c.game}:${c.lang}`) && games.includes(c.game);
  });
  log("");
  log(`Bisher im Katalog: ${store.size} · neu oder geändert: ${todo.length} · nur Angaben geändert: ${changed.length} · nicht mehr in der Quelle: ${goneSafe.length}`);

  if (dryRun) return finish();

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !token) throw new Error("CLOUDFLARE_ACCOUNT_ID und CLOUDFLARE_API_TOKEN fehlen");
  const embed = createEmbedder(accountId, token);

  if (ensureIndex()) {
    log("Katalog bei Cloudflare neu angelegt.");
    // Neu angelegt, aber Zwischenspeicher vorhanden: alles Vorhandene hochladen
    const all = [...store.values()];
    for (let i = 0; i < all.length; i += 5000) upsertCards(all.slice(i, i + 5000));
  }

  if (changed.length > 0) {
    for (const c of changed) store.set(c.id, c);
    upsertCards(changed);
    saveStore(storeFile, store);
  }

  // Neue Karten in Portionen: laden, Fingerabdruck, speichern
  const queue = todo.slice(0, Math.max(0, maxNew));
  let added = 0;
  let failed = 0;
  for (let i = 0; i < queue.length && Date.now() < deadline; i += CHUNK) {
    const chunk = queue.slice(i, i + CHUNK);
    const images = await mapLimit(chunk, DOWNLOADS, (c) => loadImage(c.image));
    const ready = chunk.map((c, k) => ({ c, img: images[k] })).filter((x): x is { c: CatalogCard; img: Buffer } => x.img !== null);
    failed += chunk.length - ready.length;
    const batches: (typeof ready)[] = [];
    for (let k = 0; k < ready.length; k += EMBED_BATCH) batches.push(ready.slice(k, k + EMBED_BATCH));
    const vectors = await mapLimit(batches, EMBED_PARALLEL, (b) => embed(b.map((x) => toDataUri(x.img))));
    const stored: StoredCard[] = batches.flatMap((b, k) => b.map((x, j) => ({ ...x.c, v: vectors[k][j] })));
    upsertCards(stored);
    for (const c of stored) store.set(c.id, c);
    saveStore(storeFile, store);
    added += stored.length;
    console.log(`  … ${Math.min(i + CHUNK, queue.length)} von ${queue.length} bearbeitet`);
  }
  log(`Neu im Katalog: ${added}${failed ? ` · Bild nicht ladbar: ${failed}` : ""}`);
  const left = todo.length - added - failed;
  if (left > 0) log(`Noch offen: ${left} Karten – der nächste Lauf macht weiter.`);

  if (goneSafe.length > 0 && goneSafe.length < Math.max(50, store.size * 0.1)) {
    deleteCards(goneSafe);
    for (const id of goneSafe) store.delete(id);
    saveStore(storeFile, store);
    log(`Entfernt (nicht mehr in der Quelle): ${goneSafe.length}`);
  } else if (goneSafe.length > 0) {
    log(`Achtung: ${goneSafe.length} Karten fehlen in der Quelle – zu viele, um sie automatisch zu entfernen.`);
  }
  log(`Jetzt im Katalog: ${store.size} Karten`);

  if (testCount > 0 && store.size > 0) await selfTest([...store.values()]);
  finish();
}

async function selfTest(catalog: StoredCard[]) {
  const rand = seededRandom(20261207);
  // Auswahl und Verfälschungen vorab festlegen, damit jeder Lauf dieselben Testbilder erzeugt
  const picks = pickTestCards(catalog, testCount, rand).map((card) => ({ card, d: distortion(rand) }));
  const embed = createEmbedder(process.env.CLOUDFLARE_ACCOUNT_ID!, process.env.CLOUDFLARE_API_TOKEN!);
  const prepared = await mapLimit(picks, DOWNLOADS, async ({ card, d }) => {
    const img = await loadImage(card.image);
    return img ? { card, img: await distortImage(img, d) } : null;
  });
  const ready = prepared.filter((x): x is { card: StoredCard; img: Buffer } => x !== null);
  const outcomes: TestOutcome[] = [];
  for (let i = 0; i < ready.length; i += EMBED_BATCH) {
    const batch = ready.slice(i, i + EMBED_BATCH);
    const vectors = await embed(batch.map((x) => toDataUri(x.img)));
    batch.forEach((x, k) => outcomes.push(evaluate(x.card, vectors[k], catalog)));
  }
  log("");
  log("### Selbsttest (Kartenbilder wie Handyfotos verfälscht)");
  log("");
  log(report(outcomes));
}

function finish() {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) appendFileSync(file, summary.join("\n") + "\n");
}

main().catch((e) => {
  log(`Fehler: ${e instanceof Error ? e.message : String(e)}`);
  finish();
  process.exit(1);
});
