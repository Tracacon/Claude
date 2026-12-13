import { odooEventPage } from "./event-hall-plan";
import { FLOOR_DEALERS, standLabel } from "./event-floor-plan";
import type { StandShop } from "./tour-stands";

type Match = Pick<StandShop, "odoo_partner_id" | "stand_nr" | "nickname">;
export function reviewStands(rows: readonly Match[], participants: readonly number[]) {
  return FLOOR_DEALERS.map(stand => {
    const direct = rows.filter(r => r.stand_nr === stand.nr);
    const booking = rows.filter(r => r.stand_nr === null && stand.odoo !== undefined && r.odoo_partner_id === stand.odoo);
    const accounts = direct.length ? direct : booking;
    return {
      nr: stand.nr, label: standLabel(stand.nr), name: stand.name,
      nickname: accounts.length === 1 ? accounts[0].nickname : null,
      ambiguous: accounts.length > 1, participating: participants.includes(stand.nr),
    };
  });
}

// Öffentlicher Vergleichsstand vom 13.12.2026 (siehe docs/APP-FIRST.md).
// Nur für die Teamansicht. Ändert weder die synchronisierten Daten noch die Besucherlinks.
const publishedDates = new Map([
  [9, { city: "Kornwestheim", date: "2027-01-03" }],
  [10, { city: "Reutlingen", date: "2027-04-03" }],
  [11, { city: "Nürtingen", date: "2027-05-09" }],
]);

export function reviewEventLinks(event: { website_url: string | null; starts_at: string; ticket_url: string | null }) {
  const page = odooEventPage(event.website_url);
  const reference = page ? publishedDates.get(page.id) : undefined;
  const start = Date.parse(event.starts_at);
  const date = Number.isFinite(start)
    ? new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" })
        .format(start)
    : null;
  let ticket: string | null = null;
  if (event.ticket_url) {
    try {
      const url = new URL(event.ticket_url);
      if (url.protocol === "https:" && !url.username && !url.password && !url.port &&
          /(^|\.)(eventim-light\.com|eventim\.de)$/.test(url.hostname)) ticket = url.href;
    } catch { /* Nicht erkannte Ziele im Team zur Prüfung kennzeichnen. */ }
  }
  return {
    page: page?.url ?? null,
    tables: page ? page.url + "?tisch=1" : null,
    reference,
    mismatch: !!reference && date !== reference.date,
    ticket,
  };
}
