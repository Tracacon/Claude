/**
 * Link zu Cardmarket, um den Preis einer Karte nachzuschauen.
 * Kennen wir die Produktnummer (siehe card-prices.ts), geht es direkt zur Karte, sonst zur Suche nach dem Namen.
 */
export function cardmarketSearchUrl(name: string, locale: string, game: "Pokemon" | "OnePiece" = "Pokemon") {
  const lang = ["de", "en", "fr", "it", "es"].includes(locale) ? locale : "en";
  return `https://www.cardmarket.com/${lang}/${game}/Products/Search?${new URLSearchParams({ searchString: name.trim() })}`;
}

/** Direkter Link zur Karte bei Cardmarket über deren Produktnummer (aus der Kartendatenbank) */
export function cardmarketProductUrl(idProduct: number, locale: string) {
  const lang = ["de", "en", "fr", "it", "es"].includes(locale) ? locale : "en";
  return `https://www.cardmarket.com/${lang}/Pokemon/Products?${new URLSearchParams({ idProduct: String(idProduct) })}`;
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
