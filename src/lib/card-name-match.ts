import { englishName, simpleName, speciesOf } from "./pokemon-names-de.ts";

/** Kleinste Angaben einer Kandidatenkarte für den Namensabgleich */
type Named = { ref: string; name: string; score: number };

/** Vorsprung für Kandidaten, deren ganzer Name zur Lesung passt („Glurak V“ → Charizard V vor Charizard VSTAR) */
const EXACT_BONUS = 0.05;

/**
 * Bild-Kandidaten mit dem gelesenen Namen nach vorn.
 * Hilft, wenn die KI den Namen lesen kann, die winzige Nummer aber nicht: Unter den Kandidaten des Bildvergleichs
 * steht die richtige Karte meist schon, nur nicht vorn.
 * - Passend ist jeder Kandidat mit demselben Pokémon im Namen („Mistys Enton“, „Strahlendes Glurak“, „Raichu & Alola-Raichu-GX“).
 *   Deutsche Namen werden über die Namensliste ins Englische übertragen (der Katalog kennt nur englische und japanische Namen).
 * - Unter den passenden entscheidet weiter der Bildvergleich; stimmt der ganze Name, gibt es einen kleinen Vorsprung.
 * - Sicher nur, wenn alle passenden Kandidaten dieselbe Karte sind.
 * Kein Pokémon-Name gelesen (z. B. nur eine Fähigkeit) oder kein Kandidat passt: null, dann zählt das Bild allein.
 */
export function filterByName<T extends Named>(
  result: { candidates: T[]; sure: boolean },
  reading: { name: string | null; name_en: string | null } | null,
): { candidates: T[]; sure: boolean } | null {
  if (!reading) return null;
  const full = [simpleName(reading.name), simpleName(reading.name_en), englishName(reading.name) ?? ""].filter((n) => n.length >= 3);
  const species = [speciesOf(reading.name), speciesOf(reading.name_en)].filter((s): s is string => Boolean(s));
  if (full.length === 0) return null;
  const rank = (c: T) => {
    const n = simpleName(c.name);
    const exact = full.includes(n);
    const same = exact || species.some((s) => n.includes(s));
    return same ? c.score + (exact ? EXACT_BONUS : 0) : null;
  };
  const fits = result.candidates.map((c) => ({ c, r: rank(c) })).filter((x): x is { c: T; r: number } => x.r !== null);
  if (fits.length === 0) return null;
  fits.sort((a, b) => b.r - a.r);
  const picked = new Set(fits.map((x) => x.c));
  const sure = new Set(fits.map((x) => x.c.ref)).size === 1;
  return { candidates: [...fits.map((x) => x.c), ...result.candidates.filter((c) => !picked.has(c))], sure };
}
