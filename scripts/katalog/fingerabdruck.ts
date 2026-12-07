/**
 * Fingerabdrücke (embeddings) von Bildern über die Bilderkennung von Cloudflare (Workers AI) berechnen.
 * Zugang über CLOUDFLARE_ACCOUNT_ID und CLOUDFLARE_API_TOKEN (Berechtigung „Workers AI“).
 */
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL, normalizeVector } from "../../src/lib/card-catalog.ts";

/** So viele Bilder pro Anfrage (jedes Bild zählt etwa 260 Bausteine, Obergrenze 8.192 pro Anfrage) */
export const EMBED_BATCH = 8;

type EmbeddingData = { index?: number; embedding?: number[] };

/** Antwort der Bilderkennung lesen: mit oder ohne Hülle { result: … } */
export function parseEmbeddings(json: unknown, expected: number): Float32Array[] {
  const root = (json && typeof json === "object" && "result" in json ? (json as { result: unknown }).result : json) as { data?: EmbeddingData[] } | null;
  const data = root?.data;
  if (!Array.isArray(data) || data.length !== expected) throw new Error(`Fingerabdrücke: ${Array.isArray(data) ? data.length : 0} statt ${expected} erhalten`);
  const sorted = [...data].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  return sorted.map((d) => {
    if (!Array.isArray(d.embedding) || d.embedding.length !== EMBEDDING_DIMENSIONS) throw new Error("Fingerabdruck hat die falsche Länge");
    return normalizeVector(d.embedding);
  });
}

/** Anfrage für mehrere Bilder: jedes Bild ist ein eigenes „Gespräch“ und bekommt einen eigenen Fingerabdruck */
export function embeddingRequest(dataUris: readonly string[]) {
  return {
    messages: dataUris.map((url) => [{ role: "user", content: [{ type: "image_url", image_url: { url } }] }]),
    dimensions: EMBEDDING_DIMENSIONS,
  };
}

export function createEmbedder(accountId: string, token: string) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${EMBEDDING_MODEL}`;
  return async function embed(dataUris: readonly string[]): Promise<Float32Array[]> {
    let last: unknown;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify(embeddingRequest(dataUris)),
          signal: AbortSignal.timeout(60_000),
        });
        if (res.status === 401 || res.status === 403) {
          throw Object.assign(new Error(`Cloudflare lehnt den Zugang ab (${res.status}). Hat der Schlüssel die Berechtigung „Workers AI“?`), { fatal: true });
        }
        if (!res.ok) throw new Error(`Cloudflare: Antwort ${res.status} ${(await res.text()).slice(0, 300)}`);
        return parseEmbeddings(await res.json(), dataUris.length);
      } catch (e) {
        if ((e as { fatal?: boolean }).fatal) throw e;
        last = e;
        await new Promise((r) => setTimeout(r, 1500 * 2 ** attempt));
      }
    }
    throw last instanceof Error ? last : new Error(String(last));
  };
}
