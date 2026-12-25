import type { Dealer, FloorBrands } from "./event-details";
import type { ChallengeBoard } from "./dealer-challenge";
import { floorLogos } from "./event-floor-dealers";
import { FLOOR_DEALERS, FLOOR_TABLES } from "./event-floor-plan";

/** Händlerstände für den 3D-Rundgang im DAS K: dieselben geprüften Angaben wie im Hallenplan der App. */

/** Zeile aus public.event_stand_shops: ein Händlerkonto des Termins */
export type StandShop = {
  nickname: string;
  odoo_partner_id: number | null;
  stand_nr: number | null;
  shop_name: string | null;
  logo: string | null;
  listings: number;
};

export type TourStand = {
  nr: number;
  name: string;
  /** Tische laut Ausstellerplan */
  tische: number;
  /** Bildadressen in der App, bestes zuerst; bei Stand 30 je Händler eines */
  logos: string[];
  /** Rundes Charakterbild aus der Händler-Challenge */
  figur: string | null;
  /** Mitgliedsname für den Shop in der App und Zahl der aktiven Inserate */
  shop: { nickname: string; name: string | null; angebote: number } | null;
};

const IMAGE_HOSTS = ["www.tracacon.de", "tracacon.de", "tracacon.odoo.com"] as const;
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const STORAGE_PATH = new RegExp(`^(${UUID})/(${UUID})\\.jpg$`);
const IMAGE_ROUTE = "/api/rundgang/standbild?b=";

/** Der Rundgang lädt Bilder nur von der App selbst. Fremde Adressen werden zu einem kurzen Verweis, den die App auflöst. */
function odooRef(url: string) {
  try {
    const u = new URL(url);
    const host = (IMAGE_HOSTS as readonly string[]).indexOf(u.hostname);
    const id = u.pathname.match(/^\/web\/image\/([1-9]\d{0,9})\/160x160$/)?.[1];
    return u.protocol === "https:" && host >= 0 && id ? `${IMAGE_ROUTE}o${host}.${id}` : null;
  } catch {
    return null;
  }
}

function storageRef(kind: "l" | "f", path: string | null | undefined) {
  const m = path?.match(STORAGE_PATH);
  return m ? `${IMAGE_ROUTE}${kind}.${m[1]}.${m[2]}` : null;
}

/** Verweis aus tourStands zurück zur echten Bildadresse; null bei allem, was nicht genau passt. */
export function standImageSource(ref: string | null, supabaseUrl: string | undefined) {
  if (!ref) return null;
  const odoo = ref.match(/^o([0-2])\.([1-9]\d{0,9})$/);
  if (odoo) return `https://${IMAGE_HOSTS[Number(odoo[1])]}/web/image/${odoo[2]}/160x160`;
  const stored = ref.match(new RegExp(`^([lf])\\.(${UUID})\\.(${UUID})$`));
  if (!stored || !supabaseUrl) return null;
  const bucket = stored[1] === "l" ? "haendler-logos" : "haendler-challenge";
  return `${supabaseUrl}/storage/v1/object/public/${bucket}/${stored[2]}/${stored[3]}.jpg`;
}

export function tourStands(
  dealers: readonly Pick<Dealer, "name" | "logo_url">[],
  board: ChallengeBoard | null,
  shops: readonly StandShop[],
  brands: FloorBrands = {},
): TourStand[] {
  const planLogos = floorLogos(dealers, brands);
  return FLOOR_DEALERS.map((stand) => {
    // Sicher zugeordnet ist ein Konto über den freigegebenen Challenge-Stand, sonst über den Odoo-Kontakt der Buchung.
    const byStand = shops.filter((s) => s.stand_nr === stand.nr);
    const byBooking = shops.filter((s) => s.stand_nr === null && stand.odoo !== undefined && s.odoo_partner_id === stand.odoo);
    const accounts = byStand.length ? byStand : byBooking;
    const account = accounts.length === 1 ? accounts[0] : null;
    const logos = [
      odooRef(brands[stand.nr]?.logo ?? ""),
      account?.logo?.startsWith("https://") ? odooRef(account.logo) : storageRef("l", account?.logo),
      ...(planLogos[stand.nr] ?? []).flatMap((group) => group).map((src) => (src.startsWith("/") ? src : odooRef(src))),
    ].filter((src): src is string => src !== null);
    const figure = board?.dealers.find((d) => d.stand_nr === stand.nr);
    return {
      nr: stand.nr,
      name: brands[stand.nr]?.name ?? stand.name,
      tische: FLOOR_TABLES.filter((t) => t.nr === stand.nr).length,
      logos: [...new Set(logos)],
      figur: storageRef("f", figure?.avatar),
      shop: account ? { nickname: account.nickname, name: account.shop_name, angebote: account.listings } : null,
    };
  });
}
