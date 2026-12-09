/**
 * Kartenkatalog für die eigene Kartenerkennung (Bildvergleich).
 *
 * Von jeder Karte gibt es ein Bild aus einer offenen Kartendatenbank. Daraus wird ein „Fingerabdruck“
 * (eine Reihe von Zahlen, englisch: embedding) berechnet und bei Cloudflare (Vectorize) gespeichert.
 * Beim Scannen bekommt das Handyfoto ebenfalls einen Fingerabdruck; die ähnlichsten Fingerabdrücke
 * im Katalog sind die wahrscheinlichsten Karten.
 *
 * Diese Datei legt fest, wie Karten im Katalog heißen und beschrieben werden. Sie wird vom
 * Katalog-Programm (scripts/katalog) und später vom Scanner in der App benutzt – beide müssen
 * dieselben Regeln verwenden. Keine Abhängigkeiten, damit beides sie einbinden kann.
 */

/** Name des Katalogs bei Cloudflare Vectorize */
export const CATALOG_INDEX = "tracacon-karten";

export const BANDAI_JAPAN_ORIGIN = "https://www.onepiece-cardgame.com";

export const BANDAI_ENGLISH_ORIGIN = "https://en.onepiece-cardgame.com";

/** Katalog und Scanner verwenden dasselbe offizielle Kartenbild von Bandai (japanisch oder englisch). */
export function bandaiImage(ref: string): string | null {
  const m = ref.match(/^bandai-(ja|en):([A-Za-z0-9_-]+\.png)$/);
  if (!m) return null;
  return `${m[1] === "en" ? BANDAI_ENGLISH_ORIGIN : BANDAI_JAPAN_ORIGIN}/images/cardlist/card/${m[2]}`;
}

/** @deprecated Name aus der ersten Fassung, gilt für japanisch und englisch */
export const bandaiJapanImage = bandaiImage;
/** Modell für die Fingerabdrücke (Bilder und Fotos müssen dasselbe Modell benutzen) */
export const EMBEDDING_MODEL = "@cf/google/embeddinggemma-2";
/** Länge eines Fingerabdrucks */
export const EMBEDDING_DIMENSIONS = 768;

export const CATALOG_GAMES = ["pokemon", "onepiece"] as const;
export type CatalogGame = (typeof CATALOG_GAMES)[number];

export const CATALOG_LANGS = ["de", "en", "ja"] as const;
export type CatalogLang = (typeof CATALOG_LANGS)[number];

const GAME_SHORT: Record<CatalogGame, string> = { pokemon: "pk", onepiece: "op" };

/** Eine Karte im Katalog */
export type CatalogCard = {
  /** Eindeutige Kennung im Katalog, z. B. "pk:de:sv03.5-199" (höchstens 64 Zeichen) */
  id: string;
  game: CatalogGame;
  lang: CatalogLang;
  /** Verweis auf die Karte in der Quelle, z. B. "tcgdex:sv03.5-199" oder "optcg:OP01-077_p1" */
  ref: string;
  /** Kennung des Sets in der Quelle, z. B. "sv03.5" oder "OP-01" */
  set: string;
  setName: string;
  /** Nummer, wie sie auf der Karte steht, z. B. "199/165" oder "OP01-077" */
  number: string;
  name: string;
  /** Adresse des Kartenbilds in der Quelle */
  image: string;
};

/** Angaben, die zu jedem Fingerabdruck bei Cloudflare gespeichert werden (ohne Bild-Adresse und Kennung) */
export type CatalogMetadata = Pick<CatalogCard, "game" | "lang" | "ref" | "set" | "number" | "name">;

/** Höchstlänge einer Kennung bei Cloudflare Vectorize (in Bytes) */
const MAX_ID_BYTES = 64;

/** Kennung im Katalog aus Spiel, Sprache und Kennung in der Quelle */
/**
 * Sets von „Pokémon TCG Pocket“ (nur im Handyspiel, keine echten Karten), z. B. „A1“ (Genetic Apex), „B1a“, Promos „P-A“.
 * TCGdex führt sie wie echte Sets. Im Katalog und beim Scannen haben sie nichts verloren: Kein Foto einer echten
 * Karte darf zu einer solchen Karte führen.
 */
export function isPocketSet(setId: string) {
  return /^(?:[AB]\d+[a-z]?|P-[A-Z])$/.test(setId);
}

/** Karten-Kennung aus dem Verweis („tcgdex:A1-001“ → Set „A1“) als Pocket-Karte erkennen */
export function isPocketRef(ref: string) {
  if (!ref.startsWith("tcgdex:")) return false;
  const id = ref.slice("tcgdex:".length);
  const i = id.lastIndexOf("-");
  return i > 0 && isPocketSet(id.slice(0, i));
}

export function catalogId(game: CatalogGame, lang: CatalogLang, sourceId: string): string {
  const id = `${GAME_SHORT[game]}:${lang}:${sourceId}`;
  if (new TextEncoder().encode(id).length > MAX_ID_BYTES) throw new Error(`Kennung zu lang: ${id}`);
  return id;
}

/** Gemeinsame Kartenverweise für Katalog, Scanner und Sammlung. */
export function pokemonCardRef(id: string) {
  const officialId = id.match(/^jp-(\d{1,8})$/)?.[1];
  return officialId ? `pokemon-ja:${officialId}` : `tcgdex:${id}`;
}

export function pokemonCardId(ref: string): string | null {
  const officialId = ref.match(/^pokemon-ja:(\d{1,8})$/)?.[1];
  if (officialId) return `jp-${officialId}`;
  return ref.match(/^tcgdex:([A-Za-z0-9._-]{1,60})$/)?.[1] ?? null;
}

export function catalogMetadata(card: CatalogCard): CatalogMetadata {
  return { game: card.game, lang: card.lang, ref: card.ref, set: card.set, number: card.number, name: card.name.slice(0, 120) };
}

/** Fingerabdruck auf Länge 1 bringen: Dann ist das Skalarprodukt gleich der Kosinus-Ähnlichkeit */
export function normalizeVector(v: ArrayLike<number>): Float32Array {
  let sum = 0;
  for (let i = 0; i < v.length; i++) sum += v[i] * v[i];
  const len = Math.sqrt(sum) || 1;
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i] / len;
  return out;
}

/** Kosinus-Ähnlichkeit zweier normierter Fingerabdrücke (1 = gleich, 0 = nichts gemeinsam) */
export function similarity(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}

/** Die k ähnlichsten Einträge (absteigend), Fingerabdrücke müssen normiert sein */
export function topMatches<T extends { v: Float32Array }>(query: Float32Array, items: readonly T[], k: number): { item: T; score: number }[] {
  const best: { item: T; score: number }[] = [];
  for (const item of items) {
    const score = similarity(query, item.v);
    if (best.length < k || score > best[best.length - 1].score) {
      best.push({ item, score });
      best.sort((x, y) => y.score - x.score);
      if (best.length > k) best.pop();
    }
  }
  return best;
}

type EmbeddingData = { index?: number; embedding?: number[] };

/** Anfrage für mehrere Bilder: jedes Bild ist ein eigenes „Gespräch“ und bekommt einen eigenen Fingerabdruck */
export function embeddingRequest(dataUris: readonly string[]) {
  return {
    messages: dataUris.map((url) => [{ role: "user", content: [{ type: "image_url", image_url: { url } }] }]),
    dimensions: EMBEDDING_DIMENSIONS,
  };
}

/**
 * Antwort der Bilderkennung lesen und die Fingerabdrücke normieren. Je nach Weg (REST oder Worker) kommt sie
 * mit oder ohne Hülle { result: … }, als { data: [{ embedding }] } oder als { data: [[…]] } / { embeddings: [[…]] }.
 */
export function parseEmbeddings(json: unknown, expected: number): Float32Array[] {
  const root = (json && typeof json === "object" && "result" in json ? (json as { result: unknown }).result : json) as {
    data?: (EmbeddingData | number[])[];
    embeddings?: number[][];
  } | null;
  const data = root?.data ?? root?.embeddings;
  if (!Array.isArray(data) || data.length !== expected) {
    const keys = root && typeof root === "object" ? Object.keys(root).join(",") : typeof root;
    throw new Error(`Fingerabdrücke: ${Array.isArray(data) ? data.length : 0} statt ${expected} erhalten (Antwort: ${keys})`);
  }
  const vectors = data.map((d, i) => (Array.isArray(d) ? { index: i, embedding: d } : d)).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  return vectors.map((d) => {
    if (!Array.isArray(d.embedding) || d.embedding.length !== EMBEDDING_DIMENSIONS) {
      throw new Error(`Fingerabdruck hat die falsche Länge (${Array.isArray(d.embedding) ? d.embedding.length : typeof d.embedding})`);
    }
    return normalizeVector(d.embedding);
  });
}
