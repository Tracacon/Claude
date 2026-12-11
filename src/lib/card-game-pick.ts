/**
 * Preis-Check: Welches Kartenspiel liegt vor der Kamera, Pokémon oder One Piece?
 *
 * Der Bildvergleich sucht dafür zweimal im Katalog (ein Fingerabdruck, zwei Suchen): einmal nur Pokémon (genau wie
 * bisher, damit sich für Pokémon nichts ändert) und einmal nur One Piece. One Piece gewinnt nur, wenn seine beste
 * Karte insgesamt besser passt als die beste Pokémon-Karte und dabei selbst gut passt (Feinvergleich ab 0,4) oder
 * sicher ist. Sonst bleibt es beim Pokémon-Weg (mit KI-Lesung, wenn das Bild unsicher ist).
 *
 * Gemessen mit den echten Testfotos im Ablauf „Scanner-Messung“ (Abschnitt „Preis-Check: Spiel erkennen“).
 */

/** Feinvergleich, ab dem eine One-Piece-Karte gezeigt wird (wie SHOW_FINE im Scan-Modus) */
export const ONEPIECE_MIN_FINE = 0.4;

type Ranked = { candidates: readonly { score: number; fine: number }[]; sure: boolean };

export function onePieceWins(pokemon: Ranked | null, onepiece: Ranked | null): boolean {
  const op = onepiece?.candidates[0];
  if (!op) return false;
  const pk = pokemon?.candidates[0];
  if (pk && pk.score >= op.score) return false;
  return Boolean(onepiece?.sure) || op.fine >= ONEPIECE_MIN_FINE;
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
