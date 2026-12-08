import { catalogId, pokemonCardRef, type CatalogCard } from "./card-catalog.ts";
import { JAPAN_PRODUCTS } from "./pokemon-japan-data.ts";

export const POKEMON_JAPAN_ORIGIN = "https://www.pokemon-card.com";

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
