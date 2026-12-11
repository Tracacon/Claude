/**
 * Scanner-Messung mit echten Testfotos.
 *
 * Holt alle Testfotos aus dem Scanner-Test (Supabase, Speicher „scan-tests“) samt richtiger Karte
 * und prüft jedes Verfahren damit:
 * - Bildvergleich (Fingerabdruck + Feinvergleich, wie in der App)
 * - KI-Lesung (Name, Kürzel, Nummer) mit mehreren Modellen von Cloudflare
 * - beides zusammen (wie in der App: Übereinstimmung zählt, sonst die eindeutige Lesung, sonst das Bild)
 * Ergebnis: Trefferquote je Verfahren und Spiel, Dauer, Fehlerliste – in der Zusammenfassung bei GitHub.
 *
 * Läuft bei GitHub (.github/workflows/scanner-messung.yml). Braucht:
 *   SUPABASE_URL, SUPABASE_SECRET_KEY (Testfotos lesen), CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN
 *   und den Zwischenspeicher des Kartenkatalogs (.katalog/karten.jsonl).
 * Optionen: --modelle=a,b,c  --speicher=.katalog/karten.jsonl  --max=300
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isPocketSet, pokemonCardId, topMatches } from "../../src/lib/card-catalog.ts";
import { onePieceWins } from "../../src/lib/card-game-pick.ts";
import { STRONG_FINE } from "../../src/lib/card-name-match.ts";
import { pickByNumber } from "../../src/lib/card-number-match.ts";
import { combinedScore, decodeDescriptor, fineCompare } from "../../src/lib/card-match.ts";
import { DETAIL_PROMPT, PROMPT, mergeDetail, parseDetail, parseReading, responseText, type CardReading } from "../../src/lib/card-reading.ts";
import { PHOTO_GRAY_HEIGHT, grayOf, toDataUri } from "../katalog/bild.ts";
import { EMBED_BATCH, createEmbedder } from "../katalog/fingerabdruck.ts";
import { mapLimit } from "../katalog/quellen.ts";
import { loadStore, type StoredCard } from "../katalog/speicher.ts";

const option = (name: string, fallback: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const MODELS = option("modelle", "@cf/meta/llama-4-scout-17b-16e-instruct,@cf/mistralai/mistral-small-3.1-24b-instruct,@cf/google/gemma-3-12b-it")
  .split(",")
  .map((m) => m.trim())
  .filter(Boolean);
const STORE = option("speicher", ".katalog/karten.jsonl");
const MAX = Number(option("max", "300")) || 300;
export const CACHE = ".messung";
const CANDIDATES = 50;

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} fehlt`);
  return v;
};

const summary: string[] = [];
const log = (line = "") => {
  console.log(line);
  summary.push(line);
};

// --- Daten: Rückmeldungen und Testfotos aus Supabase ---------------------------------------

type Sample = { id: number; game: string | null; truth: string; photo: string; detail: string | null };

/** Projekt-Adresse ohne Zusatz: Supabase zeigt sie teils als „…supabase.co/rest/v1/“ an */
export function supabaseUrl() {
  return env("SUPABASE_URL").trim().replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
}

export function supabaseHeaders(): Record<string, string> {
  const key = env("SUPABASE_SECRET_KEY");
  // Neue Schlüssel (sb_secret_…) nur als apikey, alte (JWT) zusätzlich als Bearer
  return key.startsWith("eyJ") ? { apikey: key, Authorization: `Bearer ${key}` } : { apikey: key };
}

async function loadSamples(store: Map<string, StoredCard>): Promise<{ samples: Sample[]; untagged: number; notes: string[] }> {
  // Lesefunktion (Migration …_messung_lesezugang.sql): der geheime Schlüssel darf die Tabelle nicht direkt lesen
  const res = await fetch(`${supabaseUrl()}/rest/v1/rpc/scan_feedback_for_measurement`, {
    method: "POST",
    headers: { ...supabaseHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({ p_limit: MAX }),
  });
  if (!res.ok) throw new Error(`Supabase: Antwort ${res.status} ${(await res.text()).slice(0, 200)}`);
  const rows = (await res.json()) as { id: number; game: string | null; truth: string | null; chosen: string | null; note: string | null; photo: string; detail: string | null }[];
  const samples: Sample[] = [];
  const notes: string[] = [];
  let untagged = 0;
  for (const r of rows) {
    const truth = r.truth ?? (r.chosen ? store.get(r.chosen)?.ref : undefined);
    if (truth) samples.push({ id: r.id, game: r.game, truth, photo: r.photo, detail: r.detail });
    else {
      untagged++;
      if (r.note) notes.push(`- #${r.id}: „${r.note}“ (${r.photo})`);
    }
  }
  return { samples, untagged, notes };
}

export async function download(path: string): Promise<Buffer | null> {
  const file = join(CACHE, path.replace(/\//g, "_"));
  if (existsSync(file)) return readFileSync(file);
  const res = await fetch(`${supabaseUrl()}/storage/v1/object/scan-tests/${path}`, { headers: supabaseHeaders() });
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(file, buf);
  return buf;
}

// --- Katalog: Karten nach Kürzel und Nummer finden ----------------------------------------

type SetRow = [string, string, string, string, number | null];
const SET_ROWS = JSON.parse(readFileSync(new URL("../../src/lib/set-codes.json", import.meta.url), "utf8")) as SetRow[];
const setsByCode = new Map<string, string[]>();
for (const [id, code] of SET_ROWS) setsByCode.set(code.toUpperCase(), [...(setsByCode.get(code.toUpperCase()) ?? []), id]);

/** "060/103" → "60", "SWSH284" → "SWSH284", "TG05/TG30" → "TG5" */
export const localNumber = (n: string) => n.split("/")[0].toUpperCase().replace(/^([A-Z]*)0*(\d+)$/, "$1$2");
const simple = (s: string | null | undefined) => (s ?? "").toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "");

export function buildLookup(cards: StoredCard[]) {
  const bySetNumber = new Map<string, Set<string>>();
  const japaneseSets = new Map<string, string>();
  const byNumber = new Map<string, StoredCard[]>();
  for (const c of cards) {
    const n = localNumber(c.number);
    if (c.game === "pokemon" && c.lang === "ja") japaneseSets.set(c.set.toUpperCase(), c.set);
    const key = `${c.set}|${n}`;
    bySetNumber.set(key, (bySetNumber.get(key) ?? new Set()).add(c.ref));
    byNumber.set(n, [...(byNumber.get(n) ?? []), c]);
  }
  /** Karten zu einer KI-Lesung: über Kürzel + Nummer, sonst über Nummer + Name */
  return (r: CardReading): string[] => {
    if (!r.number) return [];
    const n = localNumber(r.number);
    const code = r.set_code?.toUpperCase();
    const japaneseSet = code && r.language === "ja" ? japaneseSets.get(code) : undefined;
    const sets = japaneseSet ? [japaneseSet] : code ? (setsByCode.get(code) ?? []) : [];
    const viaCode = new Set<string>();
    for (const s of sets) for (const ref of bySetNumber.get(`${s}|${n}`) ?? []) viaCode.add(ref);
    // One Piece: Nummer wie "OP01-077" ist schon eindeutig
    for (const c of byNumber.get(n) ?? []) if (c.game === "onepiece") viaCode.add(c.ref);
    if (viaCode.size > 0) return [...viaCode];
    const names = [simple(r.name), simple(r.name_en)].filter(Boolean);
    return [...new Set((byNumber.get(n) ?? []).filter((c) => names.includes(simple(c.name))).map((c) => c.ref))];
  };
}

// --- KI-Lesung über Cloudflare (REST) -------------------------------------------------------

async function ask(model: string, prompt: string, jpeg: Buffer): Promise<string> {
  const url = `https://api.cloudflare.com/client/v4/accounts/${env("CLOUDFLARE_ACCOUNT_ID")}/ai/run/${model}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${env("CLOUDFLARE_API_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: [{ role: "user", content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: toDataUri(jpeg) } }] }],
      max_tokens: 160,
      temperature: 0,
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 160)}`);
  const json = (await res.json()) as { result?: unknown };
  return responseText(json.result ?? json);
}

export async function read(model: string, photo: Buffer, detail: Buffer | null) {
  const started = Date.now();
  const [main, extra] = await Promise.all([ask(model, PROMPT, photo), detail ? ask(model, DETAIL_PROMPT, detail).catch(() => "") : Promise.resolve("")]);
  const reading = parseReading(main);
  return { reading: reading ? (mergeDetail(reading, parseDetail(extra)) ?? reading) : null, ms: Date.now() - started };
}

// --- Messung --------------------------------------------------------------------------------

type Outcome = { first: string | null; top: string[] };
/** Bildvergleich mit den Angaben der vordersten Karten (für den Abgleich mit der Lesung wie in der App) */
type ImageOutcome = Outcome & { cards: { ref: string; number: string; name: string }[]; fine: number; gap: number };
const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)} %` : "–");

async function main() {
  mkdirSync(CACHE, { recursive: true });
  log("## Scanner-Messung mit echten Testfotos");
  log();
  const store = loadStore(STORE);
  if (store.size === 0) throw new Error("Kartenkatalog (Zwischenspeicher) fehlt – erst den Ablauf „Kartenkatalog“ laufen lassen");
  // Pokémon TCG Pocket (nur im Handyspiel) wie in der App nicht berücksichtigen
  const catalog = [...store.values()].filter((c) => !(c.game === "pokemon" && isPocketSet(c.set)));
  const lookup = buildLookup(catalog);
  const { samples, untagged, notes } = await loadSamples(store);
  log(`Testfotos mit richtiger Karte: **${samples.length}** · ohne Angabe der richtigen Karte: ${untagged}`);
  if (samples.length === 0) return finish();

  const photos = await mapLimit(samples, 6, async (s) => ({ photo: await download(s.photo), detail: s.detail ? await download(s.detail) : null }));
  const ready = samples.map((s, i) => ({ s, ...photos[i] })).filter((x): x is { s: Sample; photo: Buffer; detail: Buffer | null } => x.photo !== null);

  // 1. Bildvergleich
  const embed = createEmbedder(env("CLOUDFLARE_ACCOUNT_ID"), env("CLOUDFLARE_API_TOKEN"));
  const image: ImageOutcome[] = [];
  const recall: boolean[] = [];
  /** Preis-Check: Spiel nach getrennter Suche (Pokémon / One Piece) wie in der App */
  const gameGuess: ("pokemon" | "onepiece")[] = [];
  const gameScores: string[] = [];
  const rankIn = (vector: Float32Array, gray: Awaited<ReturnType<typeof grayOf>>, game: string) => {
    const pool = topMatches(vector, catalog.filter((c) => c.game === game), CANDIDATES);
    const fine = fineCompare(gray, pool.map((h) => (h.item.d ? decodeDescriptor(h.item.d) : null)));
    const ranked = pool.map((h, j) => ({ ref: h.item.ref, fine: fine[j].score, score: combinedScore(h.score, fine[j].score) })).sort((a, b) => b.score - a.score);
    const rival = ranked.find((r) => r.ref !== ranked[0]?.ref);
    // „sicher“ wie in der App (SURE_FINE 0,4, SURE_GAP 0,07 in card-recognize.ts)
    const sure = Boolean(ranked[0] && ranked[0].fine >= 0.4 && (!rival || ranked[0].score - rival.score >= 0.07));
    return { candidates: ranked, sure };
  };
  for (let i = 0; i < ready.length; i += EMBED_BATCH) {
    const batch = ready.slice(i, i + EMBED_BATCH);
    const vectors = await embed(batch.map((x) => toDataUri(x.photo)));
    for (let k = 0; k < batch.length; k++) {
      const x = batch[k];
      const pool = topMatches(vectors[k], catalog.filter((c) => !x.s.game || c.game === x.s.game), CANDIDATES);
      recall.push(pool.some((h) => h.item.ref === x.s.truth));
      const gray = await grayOf(x.photo, PHOTO_GRAY_HEIGHT);
      const fine = fineCompare(gray, pool.map((h) => (h.item.d ? decodeDescriptor(h.item.d) : null)));
      const ranked = pool
        .map((h, j) => ({ ref: h.item.ref, number: h.item.number, name: h.item.name, fine: fine[j].score, score: combinedScore(h.score, fine[j].score) }))
        .sort((a, b) => b.score - a.score);
      const refs = [...new Set(ranked.map((r) => r.ref))];
      // Abstand zu Platz 2 wie in der App (gleiche Karte in anderer Sprache zählt nicht als Konkurrenz)
      const rival = ranked.find((r) => r.ref !== ranked[0]?.ref);
      const gap = ranked[0] ? ranked[0].score - (rival?.score ?? 0) : 0;
      image.push({ first: refs[0] ?? null, top: refs.slice(0, 5), cards: ranked.slice(0, 10), fine: ranked[0]?.fine ?? 0, gap });
      const pk = rankIn(vectors[k], gray, "pokemon");
      const op = rankIn(vectors[k], gray, "onepiece");
      gameGuess.push(onePieceWins(pk, op) ? "onepiece" : "pokemon");
      const fmt = (r: typeof pk) => (r.candidates[0] ? `${r.candidates[0].score.toFixed(3)}/${r.candidates[0].fine.toFixed(2)}${r.sure ? "/sicher" : ""}` : "–");
      gameScores.push(`#${x.s.id} ${x.s.truth}: Pokémon ${fmt(pk)} · One Piece ${fmt(op)} (${op.candidates[0]?.ref ?? "–"})`);
    }
  }

  // Preis-Check: Wird das Spiel richtig erkannt? (Pokémon darf nie als One Piece gelten)
  log("### Preis-Check: Spiel erkennen (getrennte Suche Pokémon / One Piece)");
  log();
  const trueGame = (truth: string) => (/^(?:optcg|bandai-(?:ja|en)):/.test(truth) ? "onepiece" : "pokemon");
  for (const g of ["pokemon", "onepiece"] as const) {
    const idx = ready.map((x, i) => (trueGame(x.s.truth) === g ? i : -1)).filter((i) => i >= 0);
    const right = idx.filter((i) => gameGuess[i] === g).length;
    log(`- ${g === "pokemon" ? "Pokémon" : "One Piece"}: ${right} von ${idx.length} richtig erkannt${idx.length > right ? ` (falsch: ${idx.filter((i) => gameGuess[i] !== g).map((i) => `#${ready[i].s.id}`).join(", ")})` : ""}`);
  }
  log();
  log("Je Foto (Wertung/Feinvergleich der besten Karte): " + gameScores.join(" · "));
  log();

  // Schwellen für „sicher“: Wie viele Fotos wären ohne KI-Lesung fertig, und wie viele davon falsch?
  log("### Bildvergleich allein sicher? (Feinvergleich ab … und Abstand zu Platz 2 ab …)");
  log();
  const gaps = [0.02, 0.04, 0.06, 0.08, 0.1];
  log(`| Feinvergleich | ${gaps.map((g) => `Abstand ${g}`).join(" | ")} |`);
  log(`|---|${gaps.map(() => "---").join("|")}|`);
  for (const f of [0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6]) {
    const cells = gaps.map((g) => {
      const sure = image.map((o, i) => ({ o, i })).filter(({ o }) => o.fine >= f && o.gap >= g);
      const wrong = sure.filter(({ o, i }) => o.first !== ready[i].s.truth).length;
      return `${sure.length} sicher, ${wrong} falsch`;
    });
    log(`| ${f} | ${cells.join(" | ")} |`);
  }
  log();
  log(`Je Foto (Feinvergleich / Abstand / richtig): ${image.map((o, i) => `${o.fine.toFixed(2)}/${o.gap.toFixed(3)}/${o.first === ready[i].s.truth ? "ja" : "nein"}`).join(" · ")}`);
  log();

  // 2. KI-Lesung je Modell, 3. beides zusammen
  const rows: { label: string; outcomes: Outcome[]; ms?: number; errors?: number }[] = [{ label: "Bildvergleich", outcomes: image }];
  const misses: string[] = [];
  for (const model of MODELS) {
    let errors = 0;
    const results = await mapLimit(ready, 3, async (x) => {
      try {
        return await read(model, x.photo, x.detail);
      } catch (e) {
        errors++;
        console.warn(model, e instanceof Error ? e.message : e);
        return { reading: null, ms: 0 };
      }
    });
    const ofGame = (game: string | null) => (ref: string) => !game || (game === "onepiece" ? /^(?:optcg|bandai-ja|bandai-en):/.test(ref) : pokemonCardId(ref) !== null);
    const reading: Outcome[] = results.map((r, i) => {
      const refs = r.reading ? lookup(r.reading).filter(ofGame(ready[i].s.game)) : [];
      return { first: refs.length === 1 ? refs[0] : null, top: refs.slice(0, 5) };
    });
    // Wie in der App (scanCard): 1. Nummer bestätigt eine Bild-Karte, 2. Lesung und Bild einig,
    // 3. sichere Lesung, außer das Bild ist sehr eindeutig, 4. Bild
    const both: Outcome[] = reading.map((r, i) => {
      const byNumber = pickByNumber(image[i].cards, results[i].reading)?.ref;
      const agree = r.top.find((ref) => image[i].top.includes(ref));
      const first = byNumber ?? agree ?? (image[i].fine < STRONG_FINE ? r.first : null) ?? image[i].first;
      return { first, top: [...new Set([first, ...image[i].top].filter((x): x is string => !!x))].slice(0, 5) };
    });
    const ok = results.filter((r) => r.ms > 0);
    const ms = ok.length ? Math.round(ok.reduce((a, r) => a + r.ms, 0) / ok.length) : 0;
    const short = model.split("/").pop();
    rows.push({ label: `KI-Lesung (${short})`, outcomes: reading, ms, errors });
    rows.push({ label: `Beides (${short})`, outcomes: both });
    both.forEach((o, i) => {
      if (o.first !== ready[i].s.truth && misses.length < 25 && model === MODELS[0]) {
        const rd = results[i].reading;
        misses.push(`- #${ready[i].s.id}: richtig ${ready[i].s.truth} · Bild: ${image[i].first ?? "–"} · gelesen: ${rd ? `${rd.name ?? "?"} ${rd.set_code ?? "?"} ${rd.number ?? "?"}` : "nichts"} (${ready[i].s.photo})`);
      }
    });
  }

  // Bericht
  const games = [...new Set(ready.map((x) => x.s.game ?? "alle"))];
  log();
  log(`| Verfahren | Platz 1 | unter den ersten 5 | ${games.map((g) => `${g}: Platz 1`).join(" | ")} | Dauer | Fehler |`);
  log(`|---|---|---|${games.map(() => "---").join("|")}|---|---|`);
  for (const r of rows) {
    const hit = (o: Outcome, i: number) => o.first === ready[i].s.truth;
    const inTop = (o: Outcome, i: number) => o.top.includes(ready[i].s.truth);
    const perGame = games.map((g) => {
      const idx = ready.map((x, i) => ((x.s.game ?? "alle") === g ? i : -1)).filter((i) => i >= 0);
      return pct(idx.filter((i) => hit(r.outcomes[i], i)).length, idx.length);
    });
    log(`| ${r.label} | ${pct(r.outcomes.filter(hit).length, ready.length)} | ${pct(r.outcomes.filter(inTop).length, ready.length)} | ${perGame.join(" | ")} | ${r.ms ? `${r.ms} ms` : "–"} | ${r.errors ?? "–"} |`);
  }
  log();
  log(`Bildvergleich: richtige Karte unter den ${CANDIDATES} Kandidaten bei ${pct(recall.filter(Boolean).length, recall.length)} der Fotos.`);
  if (misses.length) {
    log();
    log(`### Fehler bei „Beides (${MODELS[0].split("/").pop()})“`);
    log();
    misses.forEach((m) => log(m));
  }
  if (notes.length) {
    log();
    log("### Ohne auswählbare richtige Karte (nur Text)");
    log();
    notes.slice(0, 30).forEach((n) => log(n));
  }
  finish();
}

function finish() {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) appendFileSync(file, summary.join("\n") + "\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    log(`Fehler: ${e instanceof Error ? e.message : String(e)}`);
    finish();
    process.exit(1);
  });
}
