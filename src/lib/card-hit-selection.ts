import type { CardHit } from "@/lib/marketplace";

/**
 * Wählt den passenden Kartentreffer beim Speichern aus:
 * - Ohne explizite `selectedCardId`: erster Treffer (`hits[0]`) oder `null`.
 * - Mit explizit gewählter `selectedCardId`: ausschließlich exakter Treffer –
 *   fehlt diese Kennung beim erneuten Nachschlagen, wird NICHT still Ersatztreffer 1 gespeichert.
 */
export function resolveSubmittedCardHit(
  hits: readonly CardHit[],
  selectedCardId: string | null | undefined,
): CardHit | null {
  const clean = typeof selectedCardId === "string" ? selectedCardId.trim().replace(/^tcgdex:/, "") : "";
  if (!clean) return hits[0] ?? null;
  return hits.find((h) => h.id === clean) ?? null;
}
