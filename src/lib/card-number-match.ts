import { simpleName, speciesOf } from "./pokemon-names.ts";

/** Gedruckte Nummer zerlegen: "145/128" → { local: "145", total: "128" }, "TG01/TG30" → { local: "TG1", total: "TG30" } */
function parse(n: string | null | undefined) {
  const m = (n ?? "").trim().toUpperCase().match(/^([A-Z]{0,4})0*(\d{1,4})[A-Z]?(?:\s*\/\s*([A-Z]{0,4})0*(\d{1,4}))?$/);
  if (!m) return null;
  return { local: `${m[1]}${m[2]}`, total: m[4] ? `${m[3]}${m[4]}` : null };
}

/** Passt die gelesene Nummer zur Nummer einer Karte? Gesamtzahl nur vergleichen, wenn beide eine haben. */
export function numberFits(cardNumber: string | null | undefined, readNumber: string | null | undefined) {
  const a = parse(cardNumber);
  const b = parse(readNumber);
  if (!a || !b || a.local !== b.local) return false;
  return !a.total || !b.total || a.total === b.total;
}

function nameFits(cardName: string, reading: { name: string | null; name_en: string | null }) {
  const own = speciesOf(cardName);
  const n = simpleName(cardName);
  return [reading.name, reading.name_en].some((r) => {
    if (!r) return false;
    const s = speciesOf(r);
    return (s !== null && (own === s || n.includes(s))) || simpleName(r) === n;
  });
}

/** So viele Plätze des Bildvergleichs werden mit der gelesenen Nummer geprüft */
const NUMBER_POOL = 5;

/**
 * Unter den vordersten Kandidaten des Bildvergleichs die Karte mit der gelesenen Nummer finden.
 * Die KI liest die Nummer meist richtig, das Set-Kürzel aber oft falsch (Schwert-&-Schild-Karten haben gar keins,
 * die KI erfindet dann eines wie „SV2A“). Zeigt der Bildvergleich vorn eine Karte mit genau dieser Nummer,
 * bestätigen sich beide Verfahren – unabhängig vom gelesenen Kürzel.
 * Sicherheitsregel: Nummer mit Gesamtzahl („145/128“) oder zusätzlich passender Pokémon-Name.
 */
export function pickByNumber<T extends { ref: string; number: string; name: string }>(
  candidates: readonly T[],
  reading: { number: string | null; name: string | null; name_en: string | null } | null,
): T | null {
  return fitting(candidates, reading)[0] ?? null;
}

/**
 * Passt die gelesene Nummer zu mehreren der vordersten Karten? So bei Nachdrucken mit der Nummer des Originals
 * (30 Jahre: Klassische Sammlung). Dann bestätigt die Nummer keine davon, und das Mitglied soll nachsehen.
 */
export function numberIsShared<T extends { ref: string; number: string; name: string }>(
  candidates: readonly T[],
  reading: { number: string | null; name: string | null; name_en: string | null } | null,
): boolean {
  return fitting(candidates, reading).length > 1;
}

/** Alle Karten unter den vordersten Plätzen, zu denen die gelesene Nummer passt (jede Karte einmal) */
function fitting<T extends { ref: string; number: string; name: string }>(
  candidates: readonly T[],
  reading: { number: string | null; name: string | null; name_en: string | null } | null,
): T[] {
  if (!reading?.number) return [];
  const found: T[] = [];
  const withTotal = parse(reading.number)?.total != null;
  const seen = new Set<string>();
  for (const c of candidates) {
    if (seen.has(c.ref)) continue;
    seen.add(c.ref);
    if (seen.size > NUMBER_POOL) break;
    if (numberFits(c.number, reading.number) && (withTotal && parse(c.number)?.total != null ? true : nameFits(c.name, reading))) found.push(c);
  }
  return found;
}
