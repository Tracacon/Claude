import "server-only";
import { EMBEDDING_MODEL, embeddingRequest, parseEmbeddings, type CatalogGame, type CatalogLang } from "@/lib/card-catalog";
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
export const CANDIDATES = 40;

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

/** Schwellen für „sicher“ (vorläufig; werden mit echten Fotos von der Testseite nachgestellt) */
export const SURE_FINE = 0.5;
export const SURE_GAP = 0.08;

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Graustufenbild vom Handy prüfen: passende Größe, sonst null */
export function validGray(data: Uint8Array, width: number, height: number): GrayImage | null {
  if (!Number.isInteger(width) || !Number.isInteger(height)) return null;
  if (height < Math.max(DESC_H, 120) || height > 480 || width < DESC_W || width > 480) return null;
  if (data.length !== width * height) return null;
  return { data, width, height };
}

export function rankCandidates(matches: readonly VectorMatch[], gray: GrayImage): RecognizeResult {
  const valid = matches.filter((m) => m.metadata && str(m.metadata.ref));
  const fine = fineCompare(
    gray,
    valid.map((m) => (typeof m.metadata?.d === "string" ? decodeDescriptor(m.metadata.d) : null)),
  );
  const candidates: Recognized[] = valid
    .map((m, i) => {
      const md = m.metadata!;
      return {
        id: m.id,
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
  const first = candidates[0];
  // Gleiche Karte in anderer Sprache auf Platz 2 macht die Karte nicht unsicher
  const rival = candidates.find((c) => c.ref !== first?.ref);
  const sure = Boolean(first && first.fine >= SURE_FINE && (!rival || first.score - rival.score >= SURE_GAP));
  return { candidates, sure };
}

/** Foto erkennen. photo: JPEG des Kartenrahmens, gray: dasselbe Bild in Graustufen (vom Handy berechnet) */
export async function recognizeCard(
  env: { ai: AiRunner; index: CatalogIndex },
  photo: { base64: string; mime: string },
  gray: GrayImage,
  options: { game?: CatalogGame } = {},
): Promise<RecognizeResult> {
  const out = await env.ai.run(EMBEDDING_MODEL, embeddingRequest([`data:${photo.mime};base64,${photo.base64}`]));
  const [vector] = parseEmbeddings(out, 1);
  const { matches } = await env.index.query(Array.from(vector), {
    topK: CANDIDATES,
    returnMetadata: "all",
    filter: options.game ? { game: options.game } : undefined,
  });
  return rankCandidates(matches, gray);
}
