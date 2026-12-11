/**
 * Preis-Check: Welches Kartenspiel liegt vor der Kamera, Pokémon oder One Piece?
 *
 * Der Bildvergleich sucht dafür zweimal im Katalog (ein Fingerabdruck, zwei Suchen): einmal nur Pokémon (genau wie
 * bisher, damit sich für Pokémon nichts ändert) und einmal nur One Piece. One Piece gewinnt nur, wenn seine beste
 * Karte deutlich besser passt als die beste Pokémon-Karte (Vorsprung ab 0,12) und selbst gut passt (Feinvergleich
 * ab 0,5). Sonst bleibt es beim Pokémon-Weg (mit KI-Lesung, wenn das Bild unsicher ist).
 *
 * Gemessen am 11.12.2026 mit 69 echten Pokémon-Testfotos (Scanner-Messung, „Preis-Check: Spiel erkennen“):
 * Die erste Regel (nur „besser als Pokémon“) hielt 3 davon für One Piece, mit Vorsprung 0,01 / 0,09 / 0,09 und
 * Feinvergleich 0,43–0,48; eine davon galt sogar als „sicher“. Deshalb zählt „sicher“ hier nicht. Mit dieser Regel: 0.
 * Echte One-Piece-Testfotos gibt es noch nicht; richtige One-Piece-Karten liegen im Katalog-Selbsttest weit vorn.
 */

/** Mindest-Vorsprung der besten One-Piece-Karte vor der besten Pokémon-Karte */
export const ONEPIECE_MIN_LEAD = 0.12;
/** Feinvergleich, ab dem eine One-Piece-Karte gezeigt wird */
export const ONEPIECE_MIN_FINE = 0.5;

type Ranked = { candidates: readonly { score: number; fine: number }[]; sure: boolean };

export function onePieceWins(pokemon: Ranked | null, onepiece: Ranked | null): boolean {
  const op = onepiece?.candidates[0];
  if (!op || op.fine < ONEPIECE_MIN_FINE) return false;
  const pk = pokemon?.candidates[0];
  return !pk || op.score - pk.score >= ONEPIECE_MIN_LEAD;
}

/** Kartenspiel einer Kennung aus dem Scanner: One-Piece-Karten tragen ihren Katalog-Verweis (optcg:…, bandai-…:…) */
export function isOnePieceId(id: string | null | undefined): boolean {
  return /^(?:optcg|bandai-(?:ja|en)):/.test(id ?? "");
}

/** Japanische Karte aus der offiziellen japanischen Liste (keine Preise bei TCGdex) */
export function isOfficialJapanId(id: string | null | undefined): boolean {
  return /^jp-\d+$/.test(id ?? "");
}

/** Parallel-Karte (anderes Bild, gleiche Nummer): Bilddatei endet auf _p1, _p2 … */
export function isOnePieceParallel(id: string): boolean {
  return /_p\d+(?:\.png)?$/i.test(id);
}

/** Gibt es zu dieser Karte Preise (TCGdex/Cardmarket)? One Piece und offizielle japanische Karten nicht */
export function hasPriceSource(id: string): boolean {
  return !isOnePieceId(id) && !isOfficialJapanId(id);
}
