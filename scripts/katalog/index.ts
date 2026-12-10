/**
 * Kartenkatalog aufbauen und aktuell halten.
 *
 * 1. Alle Karten mit Bild aus den Quellen holen (Pokémon: TCGdex und Pokémon Japan, One Piece: OPTCG API und Bandai)
 * 2. Für neue oder geänderte Karten das Bild laden und einen Fingerabdruck berechnen (Cloudflare Workers AI)
 * 3. Fingerabdrücke im Katalog bei Cloudflare speichern (Vectorize)
 * 4. Selbsttest: verfälschte Kartenbilder im Katalog suchen und die Trefferquote melden
 *
 * Läuft bei GitHub (.github/workflows/kartenkatalog.yml). Lokal:
 *   CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… node scripts/katalog/index.ts [Optionen]
 * Optionen:
 *   --spiele=pokemon,onepiece   welche Kartenspiele
 *   --sprachen=de,en,ja         Sprachen der Karten
 *   --max=50000                 höchstens so viele neue Karten pro Lauf (der nächste Lauf macht weiter)
 *   --selbsttest=300            so viele Testbilder (0 = kein Selbsttest)
 *   --zeitlimit=100             nach so vielen Minuten keine neuen Karten mehr anfangen
 *   --speicher=.katalog/karten.jsonl
 *   --nur-quellen               nur zählen, nichts berechnen (ohne Cloudflare)
 *   --japan-minuten=90          höchstens so lange Nummern japanischer Pokémon-Karten nachladen
 */
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { CATALOG_GAMES, CATALOG_LANGS, isPocketSet, topMatches, type CatalogCard } from "../../src/lib/card-catalog.ts";
import { DESCRIPTOR_VERSION, cardDescriptor, decodeDescriptor, encodeDescriptor, fineCompare } from "../../src/lib/card-match.ts";
import { officialPokemonJapanCards } from "../../src/lib/pokemon-japan.ts";
import { onePieceJapanCards } from "./bandai-japan.ts";
import { pokemonJapanOfficialCards } from "./pokemon-japan-offiziell.ts";
import { CARD_GRAY_HEIGHT, PHOTO_GRAY_HEIGHT, distortImage, distortion, grayOf, normalizeImage, seededRandom, toDataUri } from "./bild.ts";
import { EMBED_BATCH, createEmbedder } from "./fingerabdruck.ts";
import { findImages } from "./bildsuche.ts";
import { fetchWithRetry, japanNumbersByName, mapLimit, onePieceCards, pokemonCards, tcgdexSets, type TcgdexSet } from "./quellen.ts";
import { METHODS, evaluate, misses, pickTestCards, report, sureReport, type Candidate, type TestOutcome } from "./selbsttest.ts";
import { loadStore, planUpdate, saveStore, type StoredCard } from "./speicher.ts";
import { deleteCards, ensureIndex, upsertCards } from "./vectorize.ts";

const CHUNK = 400;
/** Bilder gleichzeitig herunterladen (die Quellen werden von Freiwilligen betrieben) */
const DOWNLOADS = 4;
/** Anfragen an die Bilderkennung gleichzeitig */
const EMBED_PARALLEL = 4;
/** So viele Kandidaten prüft der Selbsttest höchstens (die Verfahren nutzen davon 20 bis 50) */
const CANDIDATES = 50;

/** Feinbild einer Karte aus ihrem vorbereiteten Bild */
async function descriptorOf(img: Buffer) {
  return encodeDescriptor(cardDescriptor(await grayOf(img, CARD_GRAY_HEIGHT)));
}

function option(name: string, fallback: string) {
  const arg = process.argv.find((a) => a.startsWith(`--${name}=`));
  return arg ? arg.slice(name.length + 3) : fallback;
}
const flag = (name: string) => process.argv.includes(`--${name}`);
const list = <T extends string>(value: string, allowed: readonly T[]) => value.split(",").map((s) => s.trim()).filter((s): s is T => (allowed as readonly string[]).includes(s));

const games = list(option("spiele", "pokemon,onepiece"), CATALOG_GAMES);
const langs = list(option("sprachen", "de,en,ja"), CATALOG_LANGS);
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

/** Gleiche japanische Karte aus zwei Quellen erkennen: Set-Kürzel und Nummer ("034/175" → "sv8|34") */
function japanKey(c: CatalogCard) {
  const n = c.number.match(/^\D{0,4}(\d{1,4})/)?.[1];
  return n ? `${c.set.toLowerCase()}|${Number(n)}` : null;
}

/** Karten aus allen Quellen; merkt sich, welche Quellen vollständig geladen wurden */
async function collect() {
  const cards: CatalogCard[] = [];
  const complete = new Set<string>();
  if (games.includes("pokemon")) {
    let official: CatalogCard[] = officialPokemonJapanCards;
    let officialComplete = false;
    let jaSets: TcgdexSet[] | null = null;
    if (langs.includes("ja")) {
      try {
        jaSets = await tcgdexSets("ja");
      } catch (e) {
        log(`- Pokémon (ja, TCGdex): Quelle nicht erreichbar (${e instanceof Error ? e.message : e})`);
      }
      // Nummern zuerst aus TCGdex (gleiches Set, eindeutiger Name); nur der Rest kommt von den Detailseiten
      const byName = jaSets ? japanNumbersByName(jaSets) : new Map<string, string>();
      try {
        mkdirSync(dirname(storeFile), { recursive: true });
        const found = await pokemonJapanOfficialCards({
          cacheFile: join(dirname(storeFile), "pokemon-japan.json"),
          // Ohne neue Karten (--max=0, z. B. nur Selbsttest) keine Detailseiten laden
          detailUntil: maxNew === 0 ? 0 : Math.min(deadline, Date.now() + count("japan-minuten", 90) * 60_000),
          numberFor: (c) => byName.get(`${c.set.toLowerCase()}|${c.name.normalize("NFKC")}`),
          log,
        });
        // Fest eingetragene Karten behalten ihre geprüften Angaben
        const fixed = new Map(officialPokemonJapanCards.map((c) => [c.id, c]));
        official = [...fixed.values(), ...found.cards.filter((c) => !fixed.has(c.id))];
        officialComplete = found.complete;
      } catch (e) {
        log(`- Pokémon (ja, pokemon-card.com): Quelle nicht erreichbar (${e instanceof Error ? e.message : e})`);
      }
      cards.push(...official);
    }
    const officialKeys = new Set(official.map(japanKey).filter(Boolean));
    for (const lang of langs) {
      try {
        if (lang === "ja" && !jaSets) continue;
        const sets = lang === "ja" ? jaSets! : await tcgdexSets(lang);
        let found = await pokemonCards(lang, sets);
        if (lang === "ja") {
          // Doppelte Karten (TCGdex und offizielle Liste) nur einmal: die offizielle gewinnt
          const before = found.length;
          found = found.filter((c) => !officialKeys.has(japanKey(c)));
          log(`- Pokémon (ja, TCGdex): ${found.length} zusätzliche Karten (${before - found.length} schon in der offiziellen Liste)`);
          if (officialComplete) complete.add("pokemon:ja");
        } else {
          complete.add(`pokemon:${lang}`);
          log(`- Pokémon (${lang}): ${found.length} Karten mit Bild bei TCGdex`);
          // Karten ohne TCGdex-Bild: Bild in anderen Quellen suchen (sonst fehlen sie im Katalog)
          const extra = await findImages(sets, lang);
          found = [...found, ...extra.cards];
          const sources = Object.entries(extra.bySource).map(([k, v]) => `${k} ${v}`).join(", ") || "keine";
          log(`- Pokémon (${lang}): ${extra.without} Karten ohne TCGdex-Bild · Bild gefunden: ${extra.cards.length} (${sources}) · **weiter ohne Bild: ${extra.missing.length}**`);
          if (extra.missing.length) {
            log(`  <details><summary>Noch ohne Bild (${lang})</summary>`);
            log("");
            for (const m of extra.missing) log(`  - ${m.id} · ${m.name} · ${m.set}`);
            log(`  </details>`);
          }
        }
        cards.push(...found);
      } catch (e) {
        log(`- Pokémon (${lang}): Quelle nicht erreichbar (${e instanceof Error ? e.message : e})`);
      }
    }
  }
  if (games.includes("onepiece") && langs.includes("en")) {
    let optcgComplete = false;
    try {
      const found = await onePieceCards();
      cards.push(...found.cards);
      optcgComplete = found.complete && found.cards.length > 0;
      log(`- One Piece (en, OPTCG): ${found.cards.length} Karten mit Bild${found.complete ? "" : " (nicht alle Listen erreichbar)"}`);
    } catch (e) {
      log(`- One Piece (en, OPTCG): Quelle nicht erreichbar (${e instanceof Error ? e.message : e})`);
    }
    try {
      // Offizielle englische Liste von Bandai: neue Sets und Parallelkarten, die OPTCG noch fehlen.
      // Gleiche Kennung wie bei OPTCG ("OP01-001_p1") → kommt nur einmal in den Katalog (die erste Quelle gewinnt).
      const known = new Set(cards.map((c) => c.id));
      const found = await onePieceJapanCards("en");
      const extra = found.cards.filter((c) => !known.has(c.id));
      cards.push(...extra);
      if (optcgComplete && found.complete) complete.add("onepiece:en");
      log(`- One Piece (en, Bandai): ${found.cards.length} Kartenbilder aus ${found.lists}/${found.totalLists} Listen, davon ${extra.length} zusätzlich`);
    } catch (e) {
      log(`- One Piece (en, Bandai): Quelle nicht erreichbar (${e instanceof Error ? e.message : e})`);
    }
  }
  if (games.includes("onepiece") && langs.includes("ja")) {
    try {
      const found = await onePieceJapanCards();
      cards.push(...found.cards);
      if (found.complete) complete.add("onepiece:ja");
      log(`- One Piece (ja, Bandai): ${found.cards.length} Kartenbilder aus ${found.lists}/${found.totalLists} Listen`);
    } catch (error) {
      log(`- One Piece (ja): Quelle nicht erreichbar (${error instanceof Error ? error.message : error})`);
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
  // Pokémon TCG Pocket (nur im Handyspiel) gehört nicht in den Katalog: immer entfernen, unabhängig von der Sicherheitsgrenze unten
  const pocket = [...store.values()].filter((c) => c.game === "pokemon" && isPocketSet(c.set)).map((c) => c.id);
  const pocketIds = new Set(pocket);
  // Nur Karten entfernen, deren Quelle vollständig geladen wurde (sonst würde ein Ausfall den Katalog leeren)
  const goneSafe = gone.filter((id) => {
    const c = store.get(id)!;
    return !pocketIds.has(id) && complete.has(`${c.game}:${c.lang}`) && games.includes(c.game);
  });
  log("");
  log(`Bisher im Katalog: ${store.size} · neu oder geändert: ${todo.length} · nur Angaben geändert: ${changed.length} · nicht mehr in der Quelle: ${goneSafe.length} · Pocket-Karten zum Entfernen: ${pocket.length}`);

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

  // In Portionen: Bild laden, Feinbild berechnen, Fingerabdruck (nur wenn neu oder Bild geändert), speichern
  const queue = todo.slice(0, Math.max(0, maxNew));
  let added = 0;
  let refreshed = 0;
  let failed = 0;
  for (let i = 0; i < queue.length && Date.now() < deadline; i += CHUNK) {
    const chunk = queue.slice(i, i + CHUNK);
    const images = await mapLimit(chunk, DOWNLOADS, (c) => loadImage(c.image));
    const ready = chunk.map((c, k) => ({ c, img: images[k] })).filter((x): x is { c: CatalogCard; img: Buffer } => x.img !== null);
    failed += chunk.length - ready.length;
    const descriptors = await mapLimit(ready, DOWNLOADS, (x) => descriptorOf(x.img));
    const known = (c: CatalogCard) => {
      const old = store.get(c.id);
      return old && old.image === c.image ? old.v : null;
    };
    const needEmbed = ready.filter((x) => !known(x.c));
    const batches: (typeof ready)[] = [];
    for (let k = 0; k < needEmbed.length; k += EMBED_BATCH) batches.push(needEmbed.slice(k, k + EMBED_BATCH));
    const vectors = await mapLimit(batches, EMBED_PARALLEL, (b) => embed(b.map((x) => toDataUri(x.img))));
    const fresh = new Map<string, Float32Array>();
    batches.forEach((b, k) => b.forEach((x, j) => fresh.set(x.c.id, vectors[k][j])));
    const stored: StoredCard[] = ready.map((x, k) => ({ ...x.c, v: fresh.get(x.c.id) ?? known(x.c)!, d: descriptors[k], dv: DESCRIPTOR_VERSION }));
    upsertCards(stored);
    for (const c of stored) store.set(c.id, c);
    saveStore(storeFile, store);
    added += fresh.size;
    refreshed += stored.length - fresh.size;
    console.log(`  … ${Math.min(i + CHUNK, queue.length)} von ${queue.length} bearbeitet`);
  }
  log(`Neu im Katalog: ${added} · Feinbild ergänzt: ${refreshed}${failed ? ` · Bild nicht ladbar: ${failed}` : ""}`);
  const left = todo.length - added - refreshed - failed;
  if (left > 0) log(`Noch offen: ${left} Karten – der nächste Lauf macht weiter.`);

  if (pocket.length > 0) {
    deleteCards(pocket);
    for (const id of pocket) store.delete(id);
    saveStore(storeFile, store);
    log(`Entfernt (Pokémon TCG Pocket, keine echten Karten): ${pocket.length}`);
  }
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
  // Optional nur bestimmte Sets testen (z. B. --selbsttest-sets=^swsh für Schwert & Schild)
  const only = option("selbsttest-sets", "");
  let pool = catalog;
  if (only) {
    const re = new RegExp(only, "i");
    pool = catalog.filter((c) => re.test(c.set));
    const bySet = new Map<string, number>();
    for (const c of pool) bySet.set(`${c.set}/${c.lang}`, (bySet.get(`${c.set}/${c.lang}`) ?? 0) + 1);
    log(`Selbsttest nur für Sets /${only}/: ${pool.length} Karten im Katalog`);
    log(`Je Set und Sprache: ${[...bySet].sort().map(([k, n]) => `${k}:${n}`).join(" ")}`);
  }
  const picks = pickTestCards(pool, testCount, rand).map((card) => ({ card, d: distortion(rand) }));
  const embed = createEmbedder(process.env.CLOUDFLARE_ACCOUNT_ID!, process.env.CLOUDFLARE_API_TOKEN!);
  const prepared = await mapLimit(picks, DOWNLOADS, async ({ card, d }) => {
    const img = await loadImage(card.image);
    return img ? { card, photo: await distortImage(img, d) } : null;
  });
  const ready = prepared.filter((x): x is { card: StoredCard; photo: Buffer } => x !== null);

  // 1. Bildvergleich: die ähnlichsten Fingerabdrücke
  const tops: { item: StoredCard; score: number }[][] = [];
  for (let i = 0; i < ready.length; i += EMBED_BATCH) {
    const batch = ready.slice(i, i + EMBED_BATCH);
    const vectors = await embed(batch.map((x) => toDataUri(x.photo)));
    vectors.forEach((v) => tops.push(topMatches(v, catalog, CANDIDATES)));
  }

  // 2. Feinbilder der Kandidaten (fehlende werden nur für den Test geladen, nicht gespeichert)
  const fineImages = new Map<string, Float32Array | null>();
  const missing = [...new Map(tops.flat().map((h) => [h.item.id, h.item])).values()].filter((c) => {
    if (c.d && c.dv === DESCRIPTOR_VERSION) {
      fineImages.set(c.id, decodeDescriptor(c.d));
      return false;
    }
    return true;
  });
  await mapLimit(missing, DOWNLOADS, async (c) => {
    const img = await loadImage(c.image);
    fineImages.set(c.id, img ? decodeDescriptor(await descriptorOf(img)) : null);
  });

  // 3. Feinvergleich und Auswertung je Verfahren
  const candidates: Candidate[][] = [];
  for (let i = 0; i < ready.length; i++) {
    const gray = await grayOf(ready[i].photo, PHOTO_GRAY_HEIGHT);
    const fine = fineCompare(gray, tops[i].map((h) => fineImages.get(h.item.id) ?? null));
    candidates.push(tops[i].map((h, k) => ({ item: h.item, emb: h.score, fine: fine[k].score, pos: k })));
  }
  const results = METHODS.map((method) => ({ method, outcomes: candidates.map((c, i) => evaluate(ready[i].card, c, method)) }));
  const exactOf = (o: readonly TestOutcome[]) => o.filter((x) => x.exact).length;
  const best = results.reduce((a, b) => (exactOf(b.outcomes) > exactOf(a.outcomes) ? b : a));

  log("");
  log("### Selbsttest (Kartenbilder wie Handyfotos verfälscht)");
  log("");
  log(report(results));
  log("");
  log("Wie verlässlich ist „sicher“? (gleiche Karte in anderer Sprache zählt als richtig)");
  log("");
  log(sureReport(ready.map((x) => x.card), candidates));
  log("");
  log(`Verwechslungen beim besten Verfahren („${best.method.label}“), Auswahl:`);
  log("");
  log(misses(ready.map((x) => x.card), best.outcomes));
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
