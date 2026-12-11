import type { Dealer } from "./event-details";
import { FLOOR_DEALERS } from "./event-floor-plan";

export type FloorLogos = Record<number, readonly string[]>;

const LOCAL_LOGOS = new Set([3, 19, 22, 24, 30, 31, 32, 33, 35]);
const PRIVATE_STANDS = new Set([2, 4, 5, 7, 8, 9, 10, 11, 13, 14, 16, 17, 20, 23, 26, 27, 38, 39]);
const LOGO_HOSTS = new Set(["tracacon.de", "www.tracacon.de", "tracacon.odoo.com"]);

// Geprüfte Abweichungen zwischen Buchungsname/Standplan und Shopprofil.
// Keine Zuordnung nur nach Vornamen, ähnlich klingenden Namen oder Logo-Dateinummern.
const SHOP_ALIASES: Record<number, readonly string[]> = {
  19: ["711 Games"],
  22: ["Tims Pokémon Laden"],
  24: ["VERLEIHNIX - Games & More"],
  32: ["Luke's Cardshop"],
  33: ["Game Shop 66"],
  41: ["Patricks Trödelmarkt"],
};

function normalized(name: string) {
  return name.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, "");
}

function approvedLogo(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password && !url.port &&
      LOGO_HOSTS.has(url.hostname) && /^\/web\/image\/[1-9]\d*\/160x160$/.test(url.pathname)) {
      return url.href;
    }
  } catch { /* Nicht auf eine beliebige Bildadresse ausweichen. */ }
  return null;
}

/** Nur für DAS K aufrufen, mit den bereits zur Veröffentlichung freigegebenen Händlerprofilen dieses Termins. */
export function floorLogos(dealers: readonly Pick<Dealer, "name" | "logo_url">[]): FloorLogos {
  const sources: FloorLogos = {};
  for (const stand of FLOOR_DEALERS) {
    if (PRIVATE_STANDS.has(stand.nr)) continue;
    const keys = new Set([stand.name, ...(SHOP_ALIASES[stand.nr] ?? [])].map(normalized));
    const uploads = new Set(dealers.filter(d => keys.has(normalized(d.name)))
      .map(d => approvedLogo(d.logo_url)).filter((url): url is string => url !== null));
    const urls = uploads.size === 1 ? [...uploads] : [];
    if (LOCAL_LOGOS.has(stand.nr)) urls.push(`/hallenplan/das-k-2027/stand-${stand.nr}.webp`);
    if (urls.length) sources[stand.nr] = urls;
  }
  return sources;
}

/** Ein etwaiger Name aus einer älteren Profilübernahme darf die Kurzform der Standliste nicht überschreiben. */
export function floorDealerDisplayName(name: string) {
  const [first, ...rest] = name.trim().split(/\s+/u);
  if (!first || !rest.length) return name;
  const last = rest.at(-1)!;
  const shortened = `${first} ${Array.from(last).slice(0, 2).join("")}.`;
  const known = FLOOR_DEALERS.find(s => PRIVATE_STANDS.has(s.nr) &&
    normalized(s.name) === normalized(shortened));
  return known?.name ?? name;
}
