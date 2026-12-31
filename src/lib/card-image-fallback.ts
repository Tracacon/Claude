import extra from "./card-images-extra.json";

/**
 * Kartenbilder für Karten, die bei TCGdex weder ein deutsches noch ein englisches Bild haben (neue Promos,
 * McDonald's, Trainer-Galerien, „30 Jahre: Klassische Sammlung“ …). Die Liste stammt aus der Bildsuche des
 * Kartenkatalogs (scripts/katalog/kartenbilder.ts) und nennt je Karte Quelle und Pfad.
 */
const SOURCES: Record<string, (path: string) => string> = {
  p: (x) => `https://images.pokemontcg.io/${x}.png`,
  s: (x) => `https://images.scrydex.com/pokemon/${x}/small`,
  l: (x) => `https://limitlesstcg.nyc3.digitaloceanspaces.com/tpci/${x}_SM.png`,
  t: (x) => `https://assets.tcgdex.net/${x}/low.webp`,
};

/** Kleines Bild aus einer anderen Quelle, null wenn auch dort keins bekannt ist */
export function extraCardImage(id: string): string | null {
  const entry = Object.hasOwn(extra, id) ? (extra as Record<string, string>)[id] : null;
  return entry ? (SOURCES[entry[0]]?.(entry.slice(2)) ?? null) : null;
}

/** Großes Bild zu einem gespeicherten kleinen Kartenbild */
export function largeCardImage(url: string): string {
  if (url.startsWith("https://assets.tcgdex.net/")) return url.replace(/\/low\.webp$/, "/high.webp");
  if (url.startsWith("https://images.scrydex.com/")) return url.replace(/\/small$/, "/large");
  if (url.startsWith("https://limitlesstcg.nyc3.digitaloceanspaces.com/")) return url.replace(/_SM\.png$/, "_LG.png");
  if (url.startsWith("https://images.pokemontcg.io/")) return url.replace(/(_hires)?\.png$/, "_hires.png");
  return url;
}
