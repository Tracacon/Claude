export type CardmarketGame = "Pokemon" | "OnePiece" | "YuGiOh" | "Magic" | "Lorcana";

const TCG_TO_GAME: Record<string, CardmarketGame> = {
  pokemon: "Pokemon",
  one_piece: "OnePiece",
  yugioh: "YuGiOh",
  magic: "Magic",
  lorcana: "Lorcana",
};

/** Übersetzt ein TCG aus der App in den passenden Cardmarket-Bereich (unbekannte/Sport → null). */
export function cardmarketGameForTcg(tcg: string | null | undefined): CardmarketGame | null {
  return tcg ? (TCG_TO_GAME[tcg] ?? null) : null;
}

/**
 * Link zu Cardmarket, um den Preis einer Karte nachzuschauen.
 * Kennen wir die Produktnummer (siehe card-prices.ts), geht es direkt zur Karte, sonst zur Suche nach dem Namen.
 */
export function cardmarketSearchUrl(name: string, locale: string, game: CardmarketGame = "Pokemon") {
  const lang = ["de", "en", "fr", "it", "es"].includes(locale) ? locale : "en";
  return `https://www.cardmarket.com/${lang}/${game}/Products/Search?${new URLSearchParams({ searchString: name.trim() })}`;
}

/** Direkter Link zur Karte bei Cardmarket über deren Produktnummer (aus der Kartendatenbank) */
export function cardmarketProductUrl(idProduct: number, locale: string, game: CardmarketGame = "Pokemon") {
  const lang = ["de", "en", "fr", "it", "es"].includes(locale) ? locale : "en";
  return `https://www.cardmarket.com/${lang}/${game}/Products?${new URLSearchParams({ idProduct: String(idProduct) })}`;
}

/** Zustände in der Reihenfolge von Cardmarket (Filter „minCondition“: 1 = Mint … 7 = Poor), wie CONDITIONS in marketplace.ts */
const CM_CONDITIONS = ["mint", "near_mint", "excellent", "good", "light_played", "played", "poor"];

/** Sprachnummern, mit denen Cardmarket die Angebote filtert */
const CM_LANGUAGE: Record<string, number> = { en: 1, fr: 2, de: 3, es: 4, it: 5, zh: 6, ja: 7, pt: 8, ko: 10 };

/**
 * Angebote bei Cardmarket vorfiltern: Sprache der Karte, Mindest-Zustand und Reverse Holo bzw. 1. Edition.
 * Ohne passende Angabe bleibt der Link unverändert. (Holo, Promo usw. sind bei Cardmarket eigene Produkte, kein Filter.)
 */
export function cardmarketFilter(url: string, opts: { language?: string | null; variant?: string | null; condition?: string | null }) {
  const u = new URL(url);
  const lang = opts.language ? CM_LANGUAGE[opts.language] : undefined;
  if (lang) u.searchParams.set("language", String(lang));
  const cond = opts.condition ? CM_CONDITIONS.indexOf(opts.condition) : -1;
  if (cond >= 0) u.searchParams.set("minCondition", String(cond + 1));
  if (opts.variant === "reverse_holo") u.searchParams.set("isReverseHolo", "Y");
  if (opts.variant === "first_edition") u.searchParams.set("isFirstEd", "Y");
  return u.toString();
}

/**
 * Link zu Cardmarket für Karten, zu denen die App keinen Preis kennt (One Piece, japanische Karten aus der offiziellen Liste).
 * One Piece: Suche nach der Kartennummer („OP01-077“), die bei Cardmarket im Produktnamen steht („Marco (OP01-023)“,
 * Parallel-Karten mit „(V.2)“). Pokémon: Suche nach dem englischen Namen (japanische Namen findet Cardmarket nicht).
 * Dazu die Filter für Sprache, Zustand und Variante.
 */
export function cardmarketLookupUrl(
  card: { name: string; name_en: string | null; number: string | null; onepiece: boolean },
  locale: string,
  filter: { language?: string | null; variant?: string | null; condition?: string | null } = {},
) {
  const url = card.onepiece && card.number
    ? cardmarketSearchUrl(card.number, locale, "OnePiece")
    : cardmarketSearchUrl(card.name_en ?? card.name, locale, card.onepiece ? "OnePiece" : "Pokemon");
  return cardmarketFilter(url, filter);
}

const SEARCHABLE_KINDS = new Set(["single", "slab", "sealed"]);

export type CardmarketListingLink = {
  href: string;
  /** "product": eindeutiger Treffer per Produktnummer; "search": ehrliche Suche ohne erfundene Filter */
  kind: "product" | "search";
};

function buildSearchTerm(game: CardmarketGame, name: string | null, number: string | null): string | null {
  const cleanNumber = number?.trim() || null;
  if (game === "OnePiece" && cleanNumber) return cleanNumber;
  const cleanName = name?.trim() || null;
  if (!cleanName) return cleanNumber;
  if (!cleanNumber) return cleanName;
  const shortNum = cleanNumber.split("/")[0]?.trim();
  const lower = cleanName.toLowerCase();
  if (lower.includes(cleanNumber.toLowerCase()) || (shortNum && new RegExp(`(^|\\s|#)${shortNum.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|/|$)`, "i").test(cleanName))) {
    return cleanName;
  }
  return `${cleanName} ${cleanNumber}`;
}

/**
 * Baut für ein Inserat oder einen Sammlungseintrag den passenden Cardmarket-Link:
 * - Mit bekannter Produktnummer: direkter Produktlink mit den tatsächlich vorhandenen Filtern (ohne automatisches Land).
 * - Ohne Produktnummer (z. B. manuell angelegt, One Piece, Japanisch): ehrlicher Suchlink mit Spiel, Name und Nummer,
 *   bewusst ohne erfundene Zustands- oder Variantenfilter.
 */
export function cardmarketListingLink(
  input: {
    tcg?: string | null;
    kind?: string | null;
    idProduct?: number | null;
    cardName?: string | null;
    cardNameEn?: string | null;
    cardNumber?: string | null;
    title?: string | null;
    language?: string | null;
    variant?: string | null;
    condition?: string | null;
  },
  locale: string,
): CardmarketListingLink | null {
  if (input.kind && !SEARCHABLE_KINDS.has(input.kind)) return null;
  const game = cardmarketGameForTcg(input.tcg ?? (input.idProduct ? "pokemon" : null));
  if (!game) return null;

  if (typeof input.idProduct === "number" && Number.isInteger(input.idProduct) && input.idProduct > 0) {
    return {
      kind: "product",
      href: cardmarketFilter(cardmarketProductUrl(input.idProduct, locale, game), {
        language: input.language,
        variant: input.variant,
        condition: input.condition,
      }),
    };
  }

  const term = buildSearchTerm(game, input.cardNameEn ?? input.cardName ?? input.title ?? null, input.cardNumber ?? null);
  if (!term) return null;
  return {
    kind: "search",
    href: cardmarketSearchUrl(term, locale, game),
  };
}
