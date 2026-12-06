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
