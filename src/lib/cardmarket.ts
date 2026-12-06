/**
 * Link zu Cardmarket, um den Preis einer Karte nachzuschauen.
 * Cardmarket bietet keine freie Schnittstelle; wir öffnen deshalb die Suche nach dem Kartennamen.
 */
export function cardmarketSearchUrl(name: string, locale: string) {
  const lang = ["de", "en", "fr", "it", "es"].includes(locale) ? locale : "en";
  return `https://www.cardmarket.com/${lang}/Pokemon/Products/Search?${new URLSearchParams({ searchString: name.trim() })}`;
}
