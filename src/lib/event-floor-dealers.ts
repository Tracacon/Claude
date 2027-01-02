import type { buildDealers, Dealer, EventDetails, FloorBrands, OdooRegistration } from "./event-details";
import { FLOOR_DEALERS } from "./event-floor-plan";

/** Ein oder mehrere Händler pro Stand; jede Gruppe hat ihre eigenen Ersatzquellen. */
export type FloorLogos = Record<number, readonly (readonly string[])[]>;

const LOCAL_LOGOS = new Set([3, 9, 18, 19, 24, 30, 31, 32, 33, 35]);
const PRIVATE_STANDS = new Set([2, 4, 7, 8, 10, 11, 13, 14, 16, 17, 20, 22, 23, 26, 27, 36, 38, 39, 42, 46, 47]);
const LOGO_HOSTS = new Set(["tracacon.de", "www.tracacon.de", "tracacon.odoo.com"]);

// Geprüfte Abweichungen zwischen Buchungsname/Standplan und Shopprofil.
// Keine Zuordnung nur nach Vornamen, ähnlich klingenden Namen oder Logo-Dateinummern.
const SHOP_ALIASES: Record<number, readonly string[]> = {
  5: ["Tims Pokémon Laden", "Tims Pokéladen"],
  6: ["Nick3Corners"],
  19: ["711", "711 Games"],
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

/** Die Eingabe enthält nur bestätigte, in Odoo freigegebene Tischbuchungen dieses Termins. */
export function approvedFloorBrands(
  registrations: readonly OdooRegistration[],
  build: (rows: OdooRegistration[]) => ReturnType<typeof buildDealers>,
): FloorBrands {
  const keys = new Map<number, number>();
  for (const {odoo} of FLOOR_DEALERS) if (odoo !== undefined) keys.set(odoo, (keys.get(odoo) ?? 0) + 1);
  const out: FloorBrands = {};
  for (const {nr, odoo} of FLOOR_DEALERS) {
    if (odoo === undefined || keys.get(odoo) !== 1 || nr === 30 || PRIVATE_STANDS.has(nr)) continue;
    const rows = registrations.filter(r => r.partner_id === odoo);
    const emails = new Set(rows.map(r => r.email?.trim().toLowerCase()).filter(Boolean));
    const email = [...emails][0];
    if (!email || emails.size !== 1 || registrations.some(r =>
      r.email?.trim().toLowerCase() === email && r.partner_id !== odoo)) continue;
    const matches = build(rows);
    if (matches.length !== 1) continue;
    const match = matches[0];
    out[nr] = {name: match.name, logo: approvedLogo(match.logo_url)};
  }
  return out;
}

/** Nur für DAS K aufrufen, mit den bereits zur Veröffentlichung freigegebenen Händlerprofilen dieses Termins. */
export function floorLogos(dealers: readonly Pick<Dealer, "name" | "logo_url">[], brands: FloorBrands = {}): FloorLogos {
  const sources: FloorLogos = {};
  for (const stand of FLOOR_DEALERS) {
    if (PRIVATE_STANDS.has(stand.nr)) continue;
    const groups = stand.nr === 30
      ? [["Pokémago"], ["DOCA CARDS"]]
      : [[stand.name, ...(SHOP_ALIASES[stand.nr] ?? [])]];
    const logoGroups = groups.map((group, i) => {
      const keys = new Set(group.map(normalized));
      const uploads = new Set(dealers.filter(d => keys.has(normalized(d.name)))
        .map(d => approvedLogo(d.logo_url)).filter((url): url is string => url !== null));
      const verified = approvedLogo(i === 0 ? (brands[stand.nr]?.logo ?? null) : null);
      const urls = verified ? [verified] : uploads.size === 1 ? [...uploads] : [];
      if (i === 0 && LOCAL_LOGOS.has(stand.nr)) urls.push(`/hallenplan/das-k-2027/stand-${stand.nr}.webp`);
      return urls;
    }).filter(urls => urls.length > 0);
    if (logoGroups.length) sources[stand.nr] = logoGroups;
  }
  return sources;
}

/**
 * Veröffentlichtes Händlerprofil von tracacon.de je Stand, nur bei eindeutiger Namensgleichheit.
 * Privatstände und der geteilte Stand 30 bleiben ohne Zuordnung.
 */
export function floorDealerProfiles<T extends Pick<Dealer, "name">>(dealers: readonly T[]): Record<number, T> {
  const found: Record<number, T> = {};
  for (const stand of FLOOR_DEALERS) {
    if (PRIVATE_STANDS.has(stand.nr) || stand.nr === 30) continue;
    const keys = new Set([stand.name, ...(SHOP_ALIASES[stand.nr] ?? [])].map(normalized));
    const hits = dealers.filter((d) => keys.has(normalized(d.name)));
    if (hits.length === 1) found[stand.nr] = hits[0];
  }
  return found;
}

/** Bestätigte Shop-Schreibweise und Kurzformen auch in der zusätzlichen Profil-Liste verwenden. */
export function floorDealerDisplayName(name: string) {
  const shop = FLOOR_DEALERS.find(s => s.nr === 19)?.name;
  if (shop && ["711", "711games", "7eleven"].includes(normalized(name))) return shop;
  const [first, ...rest] = name.trim().split(/\s+/u);
  if (!first || !rest.length) return name;
  const last = rest.at(-1)!;
  const shortened = `${first} ${Array.from(last).slice(0, 2).join("")}.`;
  const knownPrivateLabels = ["René Ak.", ...FLOOR_DEALERS.filter(s => PRIVATE_STANDS.has(s.nr)).map(s => s.name)];
  return knownPrivateLabels.find(label => normalized(label) === normalized(shortened)) ?? name;
}

/** Veranstalterbestätigte Nachbesetzung am 2. Januar: Event 9 (DAS K) allein.
 * Unabhängig vom verzögerten Buchungsabgleich; keine Änderung an Buchungen oder Konten.
 * Für die neuen privaten Stände gibt es noch kein bestätigtes Logo/Shopprofil.
 */
export function applyDasKDealerReplacements(details: EventDetails): EventDetails {
  const replacements = [
    { nr: 36, name: "Danijel Be.", aliases: ["Hey, Tze!", "Danijel Bevanda", "Danijel Be."] },
    { nr: 47, name: "Maximilian Sc.", aliases: ["TRACACON", "Maximilian Scholz", "Max Scholz", "Maximilian Sc.", "Max Sc."] },
  ];
  const replacedNames = new Set(replacements.flatMap(r => r.aliases.map(normalized)));
  const list = (details.dealers ?? []).filter(d => !replacedNames.has(normalized(d.name)));
  const floor_brands = { ...details.floor_brands };
  for (const {nr, name} of replacements) {
    floor_brands[nr] = {name, logo: null};
    list.push({ name, logo_url: null, tcgs: [], other: null, products: [], link_url: null, link_label: null });
  }
  return { ...details, dealers: list, floor_brands };
}
