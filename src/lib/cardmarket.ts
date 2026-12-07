/**
 * Link zu Cardmarket, um den Preis einer Karte nachzuschauen.
 * Kennen wir die Produktnummer (siehe card-prices.ts), geht es direkt zur Karte, sonst zur Suche nach dem Namen.
 */
export function cardmarketSearchUrl(name: string, locale: string) {
  const lang = ["de", "en", "fr", "it", "es"].includes(locale) ? locale : "en";
  return `https://www.cardmarket.com/${lang}/Pokemon/Products/Search?${new URLSearchParams({ searchString: name.trim() })}`;
}

/** Direkter Link zur Karte bei Cardmarket über deren Produktnummer (aus der Kartendatenbank) */
export function cardmarketProductUrl(idProduct: number, locale: string) {
  const lang = ["de", "en", "fr", "it", "es"].includes(locale) ? locale : "en";
  return `https://www.cardmarket.com/${lang}/Pokemon/Products?${new URLSearchParams({ idProduct: String(idProduct) })}`;
}

/** Sprachnummern, mit denen Cardmarket die Angebote filtert */
const CM_LANGUAGE: Record<string, number> = { en: 1, fr: 2, de: 3, es: 4, it: 5, zh: 6, ja: 7, pt: 8, ko: 10 };

/**
 * Angebote bei Cardmarket vorfiltern: Sprache der Karte und Reverse Holo bzw. 1. Edition.
 * Ohne passende Angabe bleibt der Link unverändert.
 */
export function cardmarketFilter(url: string, opts: { language?: string | null; variant?: string | null }) {
  const u = new URL(url);
  const lang = opts.language ? CM_LANGUAGE[opts.language] : undefined;
  if (lang) u.searchParams.set("language", String(lang));
  if (opts.variant === "reverse_holo") u.searchParams.set("isReverseHolo", "Y");
  if (opts.variant === "first_edition") u.searchParams.set("isFirstEd", "Y");
  return u.toString();
}
