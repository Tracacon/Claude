import "server-only";
import { codeForCardId, type ScanHit, type ScanMatch } from "@/lib/card-scan";
import { getCardImageIn, getCardInfo } from "@/lib/cards";
import { englishCardName } from "@/lib/pokemon-names";
import { bandaiImage, EMBEDDING_MODEL, embeddingRequest, isPocketRef, isPocketSet, parseEmbeddings, pokemonCardId, pokemonCardRef, type CatalogGame, type CatalogLang } from "@/lib/card-catalog";
import { STRONG_FINE, filterByName as matchByName } from "@/lib/card-name-match";
import { numberIsShared, pickByNumber } from "@/lib/card-number-match";
import { DESC_H, DESC_W, combinedScore, decodeDescriptor, fineCompare, type GrayImage } from "@/lib/card-match";

/**
 * Kartenerkennung per Bildvergleich (eigene Lösung, ohne die Schrift zu lesen):
 * 1. Fingerabdruck des Fotos über die Bilderkennung von Cloudflare (gleiches Modell wie der Katalog)
 * 2. Die ähnlichsten Karten im Katalog suchen (Cloudflare Vectorize, Katalog „tracacon-karten“)
 * 3. Feinvergleich: Foto direkt über die Feinbilder der Kandidaten legen
 * 4. Beide Wertungen zusammenrechnen; die beste Karte steht vorne
 *
 * Der Katalog wird von scripts/katalog aufgebaut (siehe dort, README.md).
 */

export type AiRunner = { run(model: string, input: unknown): Promise<unknown> };

type VectorMatch = { id: string; score: number; metadata?: Record<string, unknown> };
export type CatalogIndex = {
  query(vector: number[], options: { topK: number; returnMetadata: "all" | "indexed" | "none"; filter?: Record<string, unknown> }): Promise<{ matches: VectorMatch[] }>;
};

/** So viele Kandidaten aus dem Bildvergleich gehen in den Feinvergleich (höchstens 50 mit allen Angaben) */
export const CANDIDATES = 50;

export type Recognized = {
  id: string;
  game: CatalogGame;
  lang: CatalogLang;
  /** Verweis auf die Karte in der Quelle, z. B. "tcgdex:sv03.5-199" */
  ref: string;
  set: string;
  number: string;
  name: string;
  /** Wertungen: Bildvergleich, Feinvergleich, zusammen */
  emb: number;
  fine: number;
  score: number;
};

export type RecognizeResult = {
  candidates: Recognized[];
  /** Platz 1 ist klar besser als Platz 2 und passt im Feinvergleich gut */
  sure: boolean;
};

/**
 * Schwellen für „sicher“: Dann ist die Karte ohne KI-Lesung gefunden (spart 2–3 Sekunden).
 * Eingestellt am 9.12.2026 mit 66 echten Testfotos (Scanner-Messung, Tabelle „Bildvergleich allein sicher?“):
 * 0,4 / 0,07 → 50 von 66 sicher, 0 falsch (vorher 0,5 / 0,08 → 44). Falsche Treffer hatten höchstens 0,055 Abstand.
 */
export const SURE_FINE = 0.4;
export const SURE_GAP = 0.07;

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Graustufenbild vom Handy prüfen: passende Größe, sonst null */
export function validGray(data: Uint8Array, width: number, height: number): GrayImage | null {
  if (!Number.isInteger(width) || !Number.isInteger(height)) return null;
  if (height < Math.max(DESC_H, 120) || height > 480 || width < DESC_W || width > 480) return null;
  if (data.length !== width * height) return null;
  return { data, width, height };
}

export function rankCandidates(matches: readonly VectorMatch[], gray: GrayImage): RecognizeResult {
  // Pocket-Karten (nur im Handyspiel) nie vorschlagen, auch solange sie noch im Katalog stehen
  const valid = matches.filter((m) => m.metadata && str(m.metadata.ref) && !isPocketSet(str(m.metadata.set)) && !isPocketRef(str(m.metadata.ref)));
  const fine = fineCompare(
    gray,
    valid.map((m) => (typeof m.metadata?.d === "string" ? decodeDescriptor(m.metadata.d) : null)),
  );
  const scored: Recognized[] = valid
    .map((m, i) => {
      const md = m.metadata!;
      return {
        // Gelernte Fotos (scan-learning.ts) zählen als die Karte, zu der sie gehören (Feld „card“ = Katalogkennung)
        id: str(md.card) || m.id,
        game: (str(md.game) || "pokemon") as CatalogGame,
        lang: (str(md.lang) || "en") as CatalogLang,
        ref: str(md.ref),
        set: str(md.set),
        number: str(md.number),
        name: str(md.name),
        emb: m.score,
        fine: fine[i].score,
        score: combinedScore(m.score, fine[i].score),
      };
    })
    .sort((a, b) => b.score - a.score);
  // Jede Karte nur einmal, mit ihrer besten Wertung (Katalogbild oder eines der gelernten Fotos)
  const seen = new Set<string>();
  const candidates = scored.filter((c) => !seen.has(c.id) && Boolean(seen.add(c.id)));
  const first = candidates[0];
  // Gleiche Karte in anderer Sprache auf Platz 2 macht die Karte nicht unsicher
  const rival = candidates.find((c) => c.ref !== first?.ref);
  const sure = Boolean(first && first.fine >= SURE_FINE && (!rival || first.score - rival.score >= SURE_GAP));
  return { candidates, sure };
}

/** Jeder Schritt meldet Fehler mit seinem Namen, damit klar ist, wo es hakt */
async function step<T>(name: string, fn: () => Promise<T> | T): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    throw new Error(`${name}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300));
  }
}

/** Foto erkennen. photo: JPEG des Kartenrahmens, gray: dasselbe Bild in Graustufen (vom Handy berechnet) */
export async function recognizeCard(
  env: { ai: AiRunner; index: CatalogIndex },
  photo: { base64: string; mime: string },
  gray: GrayImage,
  options: { game?: CatalogGame } = {},
): Promise<RecognizeResult> {
  const [result] = await recognizeEach(env, photo, gray, [options.game ?? null]);
  return result;
}

/**
 * Ein Fingerabdruck, mehrere Katalogsuchen: je Kartenspiel eine eigene Kandidatenliste (null = alle Spiele).
 * Der Preis-Check sucht so Pokémon und One Piece getrennt; die Pokémon-Liste ist dieselbe wie im Sammlungs-Scan.
 */
export async function recognizeEach(
  env: { ai: AiRunner; index: CatalogIndex },
  photo: { base64: string; mime: string },
  gray: GrayImage,
  games: readonly (CatalogGame | null)[],
): Promise<RecognizeResult[]> {
  const vector = await step("Fingerabdruck", async () => {
    const out = await env.ai.run(EMBEDDING_MODEL, embeddingRequest([`data:${photo.mime};base64,${photo.base64}`]));
    return Array.from(parseEmbeddings(out, 1)[0]);
  });
  const found = await step("Katalog", () =>
    Promise.all(games.map((game) => env.index.query(vector, { topK: CANDIDATES, returnMetadata: "all", ...(game ? { filter: { game } } : {}) }))),
  );
  return step("Feinvergleich", () => found.map(({ matches }) => rankCandidates(matches, gray)));
}

export type Shot = { photo: { base64: string; mime: string }; gray: GrayImage };

/**
 * Dieselbe Karte in zwei Ausschnitten (Binder-Seite: Fach und gefundener Kartenumriss): Der Ausschnitt, der besser zum
 * Katalog passt, gewinnt. Beide Fingerabdrücke kommen aus einer Anfrage. Ist der erste Ausschnitt schon sehr eindeutig,
 * wird der zweite nicht mehr verglichen. used: Nummer des verwendeten Ausschnitts.
 */
export async function recognizeBest(
  env: { ai: AiRunner; index: CatalogIndex },
  shots: readonly [Shot, Shot],
  game: CatalogGame,
): Promise<{ result: RecognizeResult; used: 0 | 1 }> {
  const vectors = await step("Fingerabdruck", async () => {
    const out = await env.ai.run(EMBEDDING_MODEL, embeddingRequest(shots.map(({ photo }) => `data:${photo.mime};base64,${photo.base64}`)));
    return parseEmbeddings(out, shots.length).map((v) => Array.from(v));
  });
  const rank = async (i: 0 | 1) => {
    const { matches } = await step("Katalog", () => env.index.query(vectors[i], { topK: CANDIDATES, returnMetadata: "all", filter: { game } }));
    return step("Feinvergleich", () => rankCandidates(matches, shots[i].gray));
  };
  const first = await rank(0);
  if (first.sure && first.candidates[0].fine >= STRONG_FINE) return { result: first, used: 0 };
  const second = await rank(1);
  return (second.candidates[0]?.score ?? 0) > (first.candidates[0]?.score ?? 0) ? { result: second, used: 1 } : { result: first, used: 0 };
}

/** Bild einer Katalogkarte zur Anzeige (Pokémon über TCGdex bzw. die offizielle japanische Seite, One Piece direkt) */
export async function catalogImage(c: Pick<Recognized, "game" | "lang" | "ref">): Promise<string | null> {
  const pokemonId = pokemonCardId(c.ref);
  if (c.game === "pokemon" && pokemonId && (c.lang === "de" || c.lang === "en" || c.lang === "ja")) return getCardImageIn(c.lang, pokemonId).catch(() => null);
  const optcgId = c.ref.match(/^optcg:([A-Za-z0-9_-]+)$/)?.[1];
  if (optcgId) return `https://optcgapi.com/media/static/Card_Images/${optcgId}.jpg`;
  return bandaiImage(c.ref);
}

/** So viele verschiedene Karten zeigt der Scan-Modus als Auswahl */
const MAX_HITS = 4;

/** Treffer der Bilderkennung in die Form des Scan-Modus bringen (Pokémon, Kartendaten von TCGdex) */
export async function toScanMatch(result: RecognizeResult): Promise<ScanMatch | null> {
  const seen = new Set<string>();
  const picks: { candidate: Recognized; id: string }[] = [];
  for (const candidate of result.candidates) {
    const id = pokemonCardId(candidate.ref);
    if (candidate.game !== "pokemon" || !id || seen.has(id)) continue;
    seen.add(id);
    picks.push({ candidate, id });
    if (picks.length === MAX_HITS) break;
  }
  if (picks.length === 0) return null;
  const infos = await Promise.all(picks.map(({ id }) => getCardInfo(id).catch(() => null)));
  const hits: ScanHit[] = [];
  picks.forEach(({ id, candidate }, index) => {
    const info = infos[index];
    if (!info) {
      // Japanische Karte, deren offizielle Seite gerade nicht antwortet: Angaben aus dem Katalog zeigen
      if (/^jp-\d+$/.test(id) && candidate.name) hits.push({ id, name: candidate.name, name_en: englishCardName(candidate.name), set: candidate.set, number: candidate.number, image: null, code: candidate.set });
      return;
    }
    // Japanische Karten ohne englischen Namen: über die Namensliste übertragen (für die Suche bei Cardmarket)
    hits.push({ id, name: info.card_name, name_en: info.card_name_en ?? englishCardName(info.card_name), set: info.card_set, number: info.card_number, image: info.card_image, code: codeForCardId(id, candidate.set) });
  });
  if (hits.length === 0) return null;
  const first = picks[0];
  return {
    reading: { name: hits[0].name, name_en: hits[0].name_en, language: first.candidate.lang, set_code: hits[0].code, number: hits[0].number },
    hits,
    sure: result.sure && hits[0].id === first.id,
  };
}

/**
 * One-Piece-Treffer für den Preis-Check: Angaben direkt aus dem Katalog (Name, Set, Nummer wie „OP01-077“).
 * Kennung ist der Katalog-Verweis (z. B. „optcg:OP01-077_p1“); Parallel-Karten sind eigene Treffer.
 * Keine KI-Lesung (die kennt nur Pokémon), keine Preise; der Preis-Check verlinkt auf Cardmarket.
 */
export async function toOnePieceMatch(result: RecognizeResult): Promise<ScanMatch | null> {
  const seen = new Set<string>();
  const picks: Recognized[] = [];
  for (const c of result.candidates) {
    if (c.game !== "onepiece" || !c.ref || !c.number || seen.has(c.ref)) continue;
    seen.add(c.ref);
    picks.push(c);
    if (picks.length === MAX_HITS) break;
  }
  const first = picks[0];
  if (!first) return null;
  const images = await Promise.all(picks.map((c) => catalogImage(c).catch(() => null)));
  const hits: ScanHit[] = picks.map((c, i) => ({ id: c.ref, name: c.name || c.number, name_en: c.lang === "en" ? c.name || null : null, set: c.set, number: c.number, image: images[i], code: c.set || null }));
  return {
    reading: { name: first.name || null, name_en: first.lang === "en" ? first.name || null : null, language: first.lang, set_code: first.set || null, number: first.number },
    hits,
    sure: result.sure && result.candidates[0]?.ref === first.ref,
  };
}

/**
 * Ergebnis der KI-Lesung mit der Bilderkennung abgleichen: Findet die Lesung eine Karte, die auch die
 * Bilderkennung weit vorne sieht, stimmen zwei unabhängige Verfahren überein – diese Karte kommt nach vorn.
 */
export function agree(reading: ScanMatch, recognized: RecognizeResult | null): ScanMatch {
  if (!recognized || reading.hits.length === 0) return reading;
  const top = recognized.candidates.slice(0, 5).map((c) => c.ref);
  const idx = reading.hits.findIndex((h) => top.includes(pokemonCardRef(h.id)));
  if (idx < 0) return reading;
  const hits = [reading.hits[idx], ...reading.hits.filter((_, i) => i !== idx)];
  return { ...reading, hits, sure: true };
}

/**
 * Bildvergleich mit der KI-Lesung (Name, Kürzel, Nummer) zusammenführen:
 * - Steht eine von der KI gefundene Karte unter den Kandidaten, kommt sie nach vorn und gilt als sicher.
 * - Ist die KI sicher, die Karte aber nicht unter den Kandidaten, kommt sie als neuer Kandidat nach vorn.
 */
export function withReading(result: RecognizeResult, reading: ScanMatch | null): RecognizeResult & { via: "image" | "reading" | "both" } {
  if (!reading) return { ...result, via: "image" };
  // Gelesene Nummer passt zu einer der vordersten Bild-Karten: beide bestätigen sich (Kürzel egal)
  const byNumber = pickByNumber(result.candidates, reading.reading);
  if (byNumber) return { candidates: [byNumber, ...result.candidates.filter((c) => c !== byNumber)], sure: !numberIsShared(result.candidates, reading.reading), via: "both" };
  for (const hit of reading.hits.slice(0, 4)) {
    const idx = result.candidates.findIndex((c) => c.ref === pokemonCardRef(hit.id));
    if (idx >= 0) {
      const candidates = [result.candidates[idx], ...result.candidates.filter((_, i) => i !== idx)];
      return { candidates, sure: true, via: "both" };
    }
  }
  // Name gelesen, Nummer nicht: unter den Bild-Kandidaten die mit passendem Namen nach vorn
  const named = filterByName(result, reading.reading);
  if (named) return { ...named, via: "both" };
  if (!reading.sure) return { ...result, via: "image" };
  // Sehr eindeutiges Bild schlägt eine Lesung, deren Karte der Bildvergleich gar nicht kennt
  if ((result.candidates[0]?.fine ?? 0) >= STRONG_FINE) return { ...result, via: "image" };
  const hit = reading.hits[0];
  const lang = (reading.reading.language === "de" || reading.reading.language === "en" || reading.reading.language === "ja" ? reading.reading.language : "de") as CatalogLang;
  const fromReading: Recognized = { id: `pk:${lang}:${hit.id}`, game: "pokemon", lang, ref: pokemonCardRef(hit.id), set: hit.set, number: hit.number, name: hit.name, emb: 0, fine: 0, score: 0 };
  return { candidates: [fromReading, ...result.candidates], sure: true, via: "reading" };
}

/** Namensabgleich (siehe card-name-match.ts) */
export function filterByName(result: RecognizeResult, reading: { name: string | null; name_en: string | null } | null): RecognizeResult | null {
  return matchByName(result, reading);
}
