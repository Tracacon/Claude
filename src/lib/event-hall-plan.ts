const ODOO_HOSTS = new Set(["tracacon.de", "www.tracacon.de", "tracacon.odoo.com"]);
const NEW_YEAR_CARD_SHOW_ID = 9;

/** Der Plan gehört zum konkreten Odoo-Termin, nicht zum Namen, Ort oder Gewinnspiel. */
export function hasDasKHallPlan(event: { published: boolean; website_url: string | null }) {
  if (!event.published || !event.website_url) return false;
  try {
    const url = new URL(event.website_url);
    if (url.protocol !== "https:" || !ODOO_HOSTS.has(url.hostname) || url.username || url.password || url.port) return false;
    const match = url.pathname.match(/^\/(?:[a-z]{2}(?:[-_][a-z]{2})?\/)?event\/(?:[a-z\d-]+-)?([1-9]\d*)(?:\/register)?\/?$/i);
    return !!match && Number(match[1]) === NEW_YEAR_CARD_SHOW_ID;
  } catch {
    return false;
  }
}
