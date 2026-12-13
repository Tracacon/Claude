import { DEALER_PRODUCTS, DEALER_TCGS, type Dealer } from "./event-details";
import { floorDealerProfiles } from "./event-floor-dealers";
import { FLOOR_DEALERS } from "./event-floor-plan";
import type { StandShop } from "./tour-stands";

/** Händlerleiste unter dem Hallenplan: was beim gewählten Stand aufklappt. Nur Angaben, die der Händler selbst gemacht hat. */

/** Zeile aus public.event_stand_infos: ein freigegebenes Händlerkonto des Termins mit seinen eigenen Angaben */
export type StandInfoRow = StandShop & {
  about: string | null;
  link_url: string | null;
  city: string | null;
  shop_address: string | null;
  tcgs: string[];
  products: string[];
  note: string | null;
};

export type StandInfo = {
  /** Selbst gewählter Shop-Name, falls er vom Namen im Plan abweicht */
  shopName: string | null;
  /** Pfad im Speicher „haendler-logos“ */
  logo: string | null;
  /** Spiele als fertige Namen (z. B. „Pokémon“) */
  tcgs: string[];
  /** Schlüssel der Warenarten: singles, sealed, graded */
  products: string[];
  /** „Das bringe ich mit“ für diese Messe */
  note: string | null;
  about: string | null;
  city: string | null;
  address: string | null;
  link: { href: string; label: string } | null;
  /** Mitgliedsname für den Shop in der App und Zahl der aktiven Inserate */
  shop: { nickname: string; listings: number } | null;
};

const TCG_LABEL = new Map<string, string>(DEALER_TCGS.map((t) => [t.key, t.label]));
const PRODUCT_KEYS = new Set<string>(DEALER_PRODUCTS.map((p) => p.key));
const clean = (s: string | null | undefined) => s?.trim() || null;

function linkOf(url: string | null | undefined, label?: string | null) {
  const href = clean(url);
  if (!href || !/^https:\/\/[^\s]+$/i.test(href)) return null;
  return { href, label: clean(label) ?? href.replace(/^https:\/\/(www\.)?/i, "").replace(/\/$/, "") };
}

/**
 * Angaben je Standnummer. Vorrang hat das Händlerkonto der App (sicher zugeordnet wie im 3D-Rundgang:
 * freigegebener Challenge-Stand, sonst Odoo-Kontakt der Buchung, und nur wenn genau ein Konto passt).
 * Was dort fehlt, kommt aus dem veröffentlichten Händlerprofil von tracacon.de. Stände ohne Angaben fehlen.
 */
export function standInfos(dealers: readonly Dealer[], rows: readonly StandInfoRow[]): Record<number, StandInfo> {
  const odoo = floorDealerProfiles(dealers);
  const out: Record<number, StandInfo> = {};
  for (const stand of FLOOR_DEALERS) {
    const byStand = rows.filter((r) => r.stand_nr === stand.nr);
    const byBooking = rows.filter((r) => r.stand_nr === null && stand.odoo !== undefined && r.odoo_partner_id === stand.odoo);
    const accounts = byStand.length ? byStand : byBooking;
    const a = accounts.length === 1 ? accounts[0] : null;
    const o = odoo[stand.nr] ?? null;
    const tcgKeys = a?.tcgs?.length ? a.tcgs : o?.tcgs ?? [];
    const tcgs = tcgKeys.map((k) => TCG_LABEL.get(k)).filter((l): l is string => Boolean(l));
    const other = !a?.tcgs?.length ? clean(o?.other) : null;
    const info: StandInfo = {
      shopName: clean(a?.shop_name),
      logo: a?.logo ?? null,
      tcgs: other ? [...tcgs, other] : tcgs,
      products: (a?.products?.length ? a.products : o?.products ?? []).filter((k) => PRODUCT_KEYS.has(k)),
      note: clean(a?.note),
      about: clean(a?.about),
      city: clean(a?.city),
      address: clean(a?.shop_address),
      link: linkOf(a?.link_url) ?? linkOf(o?.link_url, o?.link_label),
      shop: a ? { nickname: a.nickname, listings: a.listings } : null,
    };
    if (info.shop || info.tcgs.length || info.products.length || info.link) out[stand.nr] = info;
  }
  return out;
}
