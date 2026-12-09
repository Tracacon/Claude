import { catalogId, pokemonCardRef, type CatalogCard } from "./card-catalog.ts";
import { JAPAN_PRODUCTS } from "./pokemon-japan-data.ts";

export const POKEMON_JAPAN_ORIGIN = "https://www.pokemon-card.com";

/** Erlaubte Bildadressen (wie die Datenbankregel listings_card_image_check) */
const IMAGE_PATH = /^\/assets\/images\/card_images\/large\/([A-Za-z0-9_-]{1,20})\/([A-Za-z0-9_-]{1,120}\.jpg)$/;

/** Offizielle Kartenkennung ("50856") in eine Katalogkarte umwandeln */
export function officialJapanCard(officialId: string, imagePath: string, name: string, number: string): CatalogCard | null {
  const m = imagePath.match(IMAGE_PATH);
  if (!/^\d{1,8}$/.test(officialId) || !m || !name) return null;
  const id = `jp-${officialId}`;
  return {
    id: catalogId("pokemon", "ja", id),
    game: "pokemon",
    lang: "ja",
    ref: pokemonCardRef(id),
    set: m[1],
    setName: m[1],
    number,
    name,
    image: `${POKEMON_JAPAN_ORIGIN}${imagePath}`,
  };
}

const decode = (s: string) =>
  s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

/**
 * Detailseite einer Karte auf pokemon-card.com lesen:
 * Name (Überschrift), Bild (großes Kartenbild) und Nummer ("034/175", steht unter dem Bild).
 */
export function parseJapanDetail(officialId: string, html: string): CatalogCard | null {
  const name = decode(html.match(/<h1 class="Heading1[^"]*">([\s\S]*?)<\/h1>/)?.[1] ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
  const image = html.match(/<img class="fit" src="(\/assets\/images\/card_images\/large\/[^"]+)"/)?.[1] ?? "";
  const sub = decode(html.match(/<div class="subtext[^"]*">([\s\S]*?)<\/div>/)?.[1] ?? "").replace(/<[^>]*>/g, " ");
  const number = sub.match(/([A-Za-z]{0,4}\d{1,4})\s*\/\s*([A-Za-z0-9-]{1,10})/);
  const single = number ? null : sub.match(/\b([A-Za-z]{0,4}\d{1,4})\b/);
  return officialJapanCard(officialId, image, name.slice(0, 120), number ? `${number[1]}/${number[2]}` : (single?.[1] ?? ""));
}

const byId = new Map<string, CatalogCard>();
const bySet = new Map<string, CatalogCard[]>();
for (const { set, name: setName, cards } of JAPAN_PRODUCTS) {
  const entries = cards.map(([officialId, number, name, filename]): CatalogCard => {
    const id = `jp-${officialId}`;
    return {
      id: catalogId("pokemon", "ja", id),
      game: "pokemon",
      lang: "ja",
      ref: pokemonCardRef(id),
      set,
      setName,
      number,
      name,
      image: `${POKEMON_JAPAN_ORIGIN}/assets/images/card_images/large/${set}/${filename}`,
    };
  });
  bySet.set(set.toLowerCase(), entries);
  for (const card of entries) byId.set(card.id.slice("pk:ja:".length), card);
}

export const officialPokemonJapanCards = [...byId.values()];

export function officialPokemonJapanCard(id: string) {
  return byId.get(id);
}

export function officialPokemonJapanSet(code: string) {
  return bySet.get(code.toLowerCase()) ?? [];
}

const fetched = new Map<string, Promise<CatalogCard | null>>();

/**
 * Japanische Karte von pokemon-card.com (alle offiziellen Karten, nicht nur die fest eingetragenen).
 * Wird für Treffer der Bilderkennung gebraucht; der Katalog enthält alle rund 24.000 Karten.
 */
export function fetchOfficialPokemonJapanCard(id: string): Promise<CatalogCard | null> {
  const known = byId.get(id);
  if (known) return Promise.resolve(known);
  const officialId = id.match(/^jp-(\d{1,8})$/)?.[1];
  if (!officialId) return Promise.resolve(null);
  let pending = fetched.get(officialId);
  if (!pending) {
    pending = fetch(`${POKEMON_JAPAN_ORIGIN}/card-search/details.php/card/${officialId}/regu/all`, { signal: AbortSignal.timeout(8000) })
      .then(async (res) => (res.ok ? parseJapanDetail(officialId, await res.text()) : null))
      .catch(() => null);
    if (fetched.size > 2000) fetched.clear();
    fetched.set(officialId, pending);
    // Fehlschläge nicht merken, damit der nächste Versuch neu fragt
    pending.then((card) => { if (!card) fetched.delete(officialId); });
  }
  return pending;
}
