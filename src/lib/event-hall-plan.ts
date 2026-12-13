const ODOO_HOSTS = new Set(["tracacon.de", "www.tracacon.de", "tracacon.odoo.com"]);
const NEW_YEAR_CARD_SHOW_ID = 9;

/** Nur öffentliche Veranstaltungsseiten der eigenen Odoo-Instanz. */
export function odooEventPage(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !ODOO_HOSTS.has(url.hostname) || url.username || url.password || url.port) return null;
    const match = url.pathname.match(/^\/(?:[a-z]{2}(?:[-_][a-z]{2})?\/)?event\/(?:[a-z\d-]+-)?([1-9]\d*)(?:\/register)?\/?$/i);
    if (!match) return null;
    url.search = "";
    url.hash = "";
    url.pathname = url.pathname.replace(/(?:\/register)?\/?$/i, "/register");
    return { id: Number(match[1]), url: url.href };
  } catch {
    return null;
  }
}

/** Der Plan gehört zum konkreten Odoo-Termin, nicht zum Namen, Ort oder Gewinnspiel. */
export function hasDasKHallPlan(event: { published: boolean; website_url: string | null }) {
  return event.published && odooEventPage(event.website_url)?.id === NEW_YEAR_CARD_SHOW_ID;
}
