import { buildDealers, dealerBookings, type Dealer, type DealerBooking, type OdooAnswer,
  type OdooDealerProfile, type OdooRegistration } from "./event-details";

export type PortalMode = "off" | "preview" | "active";
export function portalMode(value = process.env.TRACACON_DEALER_PORTAL): PortalMode {
  return value === "active" || value === "preview" ? value : "off";
}

export const websiteAccount = "https://www.tracacon.de/my";
export const websiteTables = "https://www.tracacon.de/aussteller";

export type ReleasedTable = OdooRegistration & { orderPartner: number | null };
export type PortalOwner = { id: number; partner: number | null; email: unknown; login: unknown; active: unknown; share: unknown };
export type PortalBooking = DealerBooking & {
  portal_uid: number | null;
  portal_reason: "ready" | "ambiguous" | "contact" | "account" | "unavailable";
  portal_shop: Dealer | null;
};

const normal = (v: unknown) => typeof v === "string" ? v.trim().toLowerCase() : "";
const validId = (id: unknown): id is number => typeof id === "number" && Number.isSafeInteger(id) && id > 0;

/**
 * Nur intern an die Buchungsfunktion senden. Die für den Termin lesbaren Angaben
 * durchlaufen dieselbe Einwilligungsprüfung wie die öffentliche Händlerliste.
 * Ein manuell eingetragener Kontakt oder ein ähnlich klingender Laden reicht nie.
 */
export function portalBookings(
  registrations: ReleasedTable[], owners: PortalOwner[] | null, profiles: OdooDealerProfile[],
  answers: OdooAnswer[], logoIds: Map<number, number>, publicUrl: string, requireDetails: boolean,
): PortalBooking[] {
  return dealerBookings(registrations, profiles).map((b): PortalBooking => {
    const no = (portal_reason: PortalBooking["portal_reason"]): PortalBooking =>
      ({ ...b, portal_uid: null, portal_shop: null, portal_reason });
    const rows = registrations.filter(r => normal(r.email) === b.email);
    const id = b.partner_id;
    if (!validId(id) || rows.some(r => r.partner_id !== id || r.orderPartner !== id)) return no("contact");
    const candidates = profiles.filter(p => normal(p.x_email) === b.email);
    if (candidates.length > 1 || registrations.some(r => r.partner_id === id && normal(r.email) !== b.email)) {
      return no("ambiguous");
    }
    if (!owners) return no("unavailable");
    const matches = owners.filter(o => o.partner === id || normal(o.login) === b.email || normal(o.email) === b.email);
    if (matches.length > 1) return no("ambiguous");
    const owner = matches[0];
    if (!owner || !validId(owner.id) || owner.active !== true || owner.share !== true ||
        owner.partner !== id || normal(owner.email) !== b.email || normal(owner.login) !== b.email) return no("account");
    const shop = buildDealers(rows, answers, candidates, logoIds, publicUrl, requireDetails)[0] ?? null;
    return { ...b, portal_uid: owner.id, portal_reason: "ready", portal_shop: shop };
  });
}

/** Nur öffentliche Logodateien derselben Website. Keine beliebigen externen Ziele. */
export function portalLogo(path: string) {
  if (!/^https:\/\/(?:www\.)?tracacon\.de\/web\/image\/[1-9]\d*\/160x160$|^https:\/\/tracacon\.odoo\.com\/web\/image\/[1-9]\d*\/160x160$/.test(path)) return null;
  return path;
}

/** Anbieter nur aus der Serverkonfiguration, niemals aus einem Link des Gastes. */
export function portalProvider(value = process.env.TRACACON_DEALER_PROVIDER): "google" | `custom:${string}` | null {
  if (value === "google") return value;
  return value && /^custom:[a-z0-9][a-z0-9-]{0,42}$/.test(value) ? value as `custom:${string}` : null;
}
