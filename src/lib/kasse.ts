import { DAS_K_EVENT } from "./hall-guest";

/** Kasse für die Tageskasse (Migration 20261218090000_kasse.sql). Die Datenbank rechnet; hier stehen nur Typen und Anzeige. */

export type KasseItem = { key: string; label: string; age: string; cents: number };
export type KasseTier = { key: string; label: string; from: string; items: KasseItem[] };
export type KasseSale = {
  ticketCode?: string | null; number: number; queueNumber: number | null; admitted: boolean; totalCents: number; persons: number; method: "bar" | "karte"; tier: string; voided: boolean;
  at: string; cashier: string | null; lines: { label: string; age: string; qty: number; unitCents: number }[] | null;
};
export type KasseState = {
  serverNow: string; berlinTime: string; rehearsal: boolean; isAdmin: boolean; pricesConfirmed: boolean; open: boolean;
  tier: { key: string; label: string; from: string } | null; nextTier: { label: string; from: string } | null;
  items: KasseItem[]; next: number | null; recent: KasseSale[];
  deskOpen: boolean; entryOpen: boolean; controlEnabled: boolean;
  issued: number; called: number; paid: number; admitted: number; admittedPersons: number;
  paidCallLimit?: number;
  directReady?: boolean; cashWaiting?: number;
  paidWaiting: { number: number; persons: number; called: boolean; deferred?: boolean }[];
  /** Ticketnummern der letzten Verkäufe, je Belegnummer */
  tickets?: Record<string, KasseTicket[]>;
  /** Einlass pausiert: until = Ende der Uhr, null = bis zur Freigabe */
  entryPause?: { until: string | null } | null;
  entryClosed?: boolean;
};
export type KasseTicket = { code: string; label: string; admitted: boolean };
export type KasseTicketCheck = { code: string | null; sale: number; tier: string; persons: number; admittedNow: number; tickets: KasseTicket[] | null };
export type HallStation = "band" | "out";
export type HallPerson = { guest?: boolean; place?: import("./hall-guest").HallPlace | null; id: string; name: string; station: HallStation | null; active: boolean; band: number; out: number };
/** Hallenzähler. Fehlt 20261225230000_hallenzaehler_stationen.sql, kommen nur inside, capacity und at. */
export type KasseHall = {
  inside: number; capacity: number | null; at: string | null;
  scanned?: number | null; scannedAt?: string | null; scannedBy?: string | null;
  band?: number; paidWait?: number; out?: number; correction?: number; sold?: number;
  people?: HallPerson[]; scans?: { scanned: number; at: string; by: string }[]; mine?: HallStation | null; me?: string | null; serverNow?: string;
};

/** Wartenummern: K an der Tageskasse, E am Einlass. So weiß jeder Gast, welcher Monitor für ihn gilt. */
export const deskNumber = (n: number) => `K ${n}`;
export const entryNumber = (n: number) => `E ${n}`;
export const entryNumbers = (from: number, to: number) => from === to ? entryNumber(from) : `E ${from}–${to}`;

/** Ticketnummer gut lesbar: ABC 123 */
export const ticketText = (code: string) => code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
export type KasseReport = {
  sales: number; persons: number; admittedPersons: number; totalCents: number; lastNumber: number; numbersMissing: number;
  byMethod: { method: string; sales: number; totalCents: number }[];
  byTier: { tier: string; sales: number; totalCents: number }[];
  byItem: { label: string; age: string; unitCents: number; qty: number }[];
  byCashier: { cashier: string; sales: number; totalCents: number }[];
  voided: { number: number; totalCents: number; reason: string; at: string; by: string | null; cashier: string | null }[];
  deskQueue: { issued: number; admitted: number; missed: number } | null;
};

/**
 * Vorbelegung aus den Preisen auf der Homepage tracacon.de (gelesen am 12.12.2026). Nur ein Vorschlag:
 * Admins prüfen die Preise je Event und bestätigen sie, erst dann öffnet die echte Kasse.
 */
export const HOMEPAGE_PRICES: KasseTier[] = [
  { key: "early", label: "Early Access", from: "10:00", items: [
    { key: "adult", label: "Erwachsene", age: "ab 18 Jahren", cents: 2490 },
    { key: "youth", label: "Jugendliche", age: "12–17 Jahre", cents: 1490 },
    { key: "kid", label: "Kinder", age: "0–11 Jahre", cents: 990 }] },
  { key: "regular", label: "Regulär", from: "11:00", items: [
    { key: "adult", label: "Erwachsene", age: "ab 18 Jahren", cents: 1490 },
    { key: "youth", label: "Jugendliche", age: "12–17 Jahre", cents: 490 },
    { key: "kid", label: "Kinder", age: "0–11 Jahre", cents: 100 }] },
  { key: "late", label: "Late Access", from: "14:00", items: [
    { key: "adult", label: "Erwachsene", age: "ab 18 Jahren", cents: 790 },
    { key: "youth", label: "Jugendliche", age: "12–17 Jahre", cents: 490 },
    { key: "kid", label: "Kinder", age: "0–11 Jahre", cents: 100 }] },
];

/** Official NYCS prices from EVENTIM.Light, verified 01.01.2027. Not a global tariff. */
const NYCS_LATE16: KasseTier = { key: "late16", label: "Late Access 16 Uhr", from: "16:00", items: [
  { key: "adult", label: "Erwachsene", age: "ab 18 Jahren", cents: 490 },
  { key: "youth", label: "Jugendliche", age: "12–17 Jahre", cents: 490 },
  { key: "kid", label: "Kinder", age: "0–11 Jahre", cents: 100 },
] };
export const hasLate16Event = (event: string) => event === DAS_K_EVENT;
/** Only draft/admin and rehearsal defaults. Never append an unconfirmed live price in the cashier. */
export function kasseSuggestedPrices(event: string, existing: KasseTier[] = []): KasseTier[] {
  const tiers = existing.length ? existing : HOMEPAGE_PRICES;
  return structuredClone(hasLate16Event(event) && !tiers.some(t => t.key === "late16" || t.from === "16:00")
    ? [...tiers, NYCS_LATE16].sort((a,b) => a.from.localeCompare(b.from)) : tiers);
}

export function euro(cents: number, locale = "de") {
  return new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" }).format(cents / 100);
}

/** „14,90“ oder „14.90“ → 1490; ungültig → null. */
export function parseEuro(text: string): number | null {
  const m = /^\s*(\d{1,4})(?:[.,](\d{1,2}))?\s*$/.exec(text);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

/** Cash input stays as typed; only valid, complete amounts become cents. */
export type CashTender = { kind: "preset" | "exact"; cents: number } | { kind: "custom"; raw: string } | null;
export function cashTenderCents(tender: CashTender): number | null {
  return tender?.kind === "custom" ? parseEuro(tender.raw) : tender?.cents ?? null;
}

/** Prefer the confirmed server tariff. Example-price rehearsal can still follow Berlin time. */
export function activeKasseTier(tiers: KasseTier[], key: string | null | undefined, berlinTime: string): KasseTier | undefined {
  return tiers.find(t => t.key === key)
    ?? tiers.filter(t => t.from <= berlinTime.slice(0, 5)).sort((a,b) => b.from.localeCompare(a.from))[0]
    ?? [...tiers].sort((a,b) => a.from.localeCompare(b.from))[0];
}

/** No automatic price change after the first ticket. Manual choice is only for the next basket. */
export function cashierTier(tiers: KasseTier[], key: string | null | undefined, berlinTime: string,
  manual: string | null, pinned: KasseTier | null): KasseTier | undefined {
  return pinned ?? tiers.find(t => t.key === manual) ?? activeKasseTier(tiers,key,berlinTime);
}

/** Admin price strings are validated together before sending a single configuration. */
export function priceDraftKey(tier: string, item: string): string { return `${tier}/${item}`; }
export function parsePriceDraft(tiers: KasseTier[], raw: Record<string,string>): KasseTier[] | null {
  const values = tiers.map(t => ({...t, items:t.items.map(i => {
    const cents = parseEuro(raw[priceDraftKey(t.key,i.key)] ?? String(i.cents/100));
    return {...i, cents:cents ?? -1};
  })}));
  return values.some(t=>t.items.some(i=>i.cents<0||i.cents>100000)) ? null : values;
}

export const KASSE_ERRORS = ["stale", "tier_changed", "prices_unconfirmed", "inactive", "invalid", "invalid_item", "no_prices", "unavailable", "forbidden"] as const;

export type KasseBlocks = {serverNow:string;current:number | null; nextAfter:string | null; waiting:number; open:{number:number;persons:number;block:number;called:boolean}[]};
