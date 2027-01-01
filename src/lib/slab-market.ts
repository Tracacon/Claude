/**
 * Letzte Verkäufe zu einem Slab in der App: Antworten von CompSniper in eine Form bringen und mit dem Etikett
 * abgleichen. Ohne Abhängigkeiten zum Server (läuft auch im Browser und in Tests).
 */
import { cleanCert, cleanGrade, slabFromPsa, type Slab, type SlabCompany } from "./slab.ts";

export type SlabSale = { date: string; usd: number; place: string | null; url: string | null };

export type SlabMarket = {
  /** Karte, wie sie zur Nummer eingetragen ist, zum Vergleichen mit dem Slab in der Hand */
  title: string;
  grade: string | null;
  number: string | null;
  /** Karte für die Suche in der Kartendatenbank, null = Name nicht einzeln angegeben */
  slab: Slab | null;
  pop: Slab["pop"] | null;
  /** Neueste zuerst, nur dieselbe Karte in derselben Note */
  sales: SlabSale[];
  /** false = die Verkäufe waren gerade nicht abrufbar (etwas anderes als „keine Verkäufe“) */
  salesKnown: boolean;
};

/** Dollar je Euro laut Europäischer Zentralbank */
export type SlabMarketAnswer = { market: SlabMarket; usdPerEur: number | null };

/**
 * Warum es keine Verkäufe gibt (nur für die Verwaltung): Schlüssel fehlt, abgelehnt, Kontingent leer, Nummer unbekannt,
 * keine Antwort in der Zeit, Störung oder Antwort nicht lesbar. detail = Antwortnummer und Kennwort des Anbieters
 */
export type SalesProblem = { why: "key" | "denied" | "quota" | "unknown" | "timeout" | "down" | "unreadable"; detail: string | null };

/** Für diese Firmen gibt es Verkäufe zur Nummer; TAG und ACE nicht */
export const MARKET_COMPANIES: readonly SlabCompany[] = ["PSA", "CGC", "BGS", "SGC"];
export const hasMarket = (slab: Pick<Slab, "company" | "cert">) => !!slab.cert && MARKET_COMPANIES.includes(slab.company);

export const MAX_SALES = 20;

/** Runde Werte für die Preisachse der Kurve, etwa vier Linien. Die erste liegt nie über, die letzte nie unter den Preisen */
export function priceLines(values: number[]): number[] {
  const flat = Math.min(...values) === Math.max(...values);
  const low = Math.min(...values) * (flat ? 0.9 : 1);
  const high = Math.max(...values) * (flat ? 1.1 : 1);
  const raw = (high - low) / 3;
  const base = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * base).find((n) => n >= raw) ?? 10 * base;
  const first = Math.floor(low / step);
  const last = Math.ceil(high / step);
  return Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toPrecision(10)));
}

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});
const str = (v: unknown, max = 120) => (typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) || null : null);
const count = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);

/** Nur echte Internetadressen, sonst kein Link */
function link(v: unknown): string | null {
  try {
    const u = new URL(String(v ?? ""));
    return u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

function salesFrom(list: unknown, read: (s: Raw) => { date: unknown; price: unknown; place: unknown; ok: boolean }): SlabSale[] {
  return (Array.isArray(list) ? list : [])
    .flatMap((x) => {
      const raw = obj(x);
      const s = read(raw);
      const time = Date.parse(String(s.date ?? ""));
      return s.ok && typeof s.price === "number" && s.price > 0 && Number.isFinite(time)
        ? [{ date: new Date(time).toISOString(), usd: s.price, place: str(s.place, 40), url: link(raw.url) }]
        : [];
    })
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, MAX_SALES);
}

/** Antwort zu einer PSA-Nummer (/v1/psa/cert); fremde Nummer oder leer → null */
export function marketFromPsa(cert: string, answer: unknown): SlabMarket | null {
  const a = obj(answer);
  const card = obj(a.card);
  const pop = obj(a.population);
  if (cleanCert(a.cert) !== cert) return null;
  const slab = slabFromPsa(cert, {
    PSACert: { CertNumber: cert, Brand: card.brand, Subject: card.subject, CardNumber: card.cardNumber, CardGrade: a.grade, GradeDescription: a.gradeLabel, TotalPopulation: pop.atGrade, PopulationHigher: pop.higher },
  });
  if (!slab) return null;
  const { grade, number } = slab;
  return {
    title: [str(card.year, 12), str(card.brand), str(card.subject), number && `#${number}`, `PSA ${grade ?? ""}`.trim()].filter(Boolean).join(" "),
    grade, number, slab, pop: slab.pop ?? null, salesKnown: true,
    // Mögliche Verwechslungen mit einer anderen Karte zählen nicht
    sales: salesFrom(a.items, (s) => ({ date: s.saleDate, price: s.salePrice, place: s.marketplace, ok: s.possibleMismatch !== true && (!grade || !s.grade || cleanGrade(s.grade) === grade) })),
  };
}

/** Antwort zu einer Nummer von CGC, BGS oder SGC (/v1/cardladder/cert) */
export function marketFromCardLadder(company: SlabCompany, cert: string, answer: unknown): SlabMarket | null {
  const a = obj(answer);
  const card = obj(a.card);
  if (cleanCert(a.cert) !== cert || String(a.grader ?? "").toUpperCase() !== company) return null;
  const title = str(card.label, 160);
  if (!title) return null;
  const same = count(obj(a.stats).population);
  const base = slabFromPsa(cert, { PSACert: { CertNumber: cert, Brand: [card.category, card.set].filter((x) => typeof x === "string").join(" "), Subject: card.player, CardNumber: card.number, CardGrade: card.grade } });
  const pop = same ? { same, higher: null } : null;
  return {
    title,
    grade: cleanGrade(card.grade),
    number: str(card.number, 20)?.replace(/^#/, "") ?? null,
    slab: base ? { ...base, company, ...(pop ? { pop } : {}) } : null,
    pop,
    salesKnown: a.salesStatus !== "unavailable",
    sales: salesFrom(a.sales, (s) => ({ date: s.date, price: s.price, place: s.platform, ok: s.verified !== false })),
  };
}

/** „SWSH020“, „020“ und „20/198“ meinen dieselbe Nummer */
const tail = (n: string | null) => {
  const m = n?.split("/")[0].match(/(\d+)\D*$/)?.[1];
  return m ? Number(m) : null;
};

/**
 * Gehört die Nummer zu diesem Slab? Eine falsch gelesene Ziffer führt sonst zu Preisen einer fremden Karte.
 * Verglichen werden Note und Kartennummer, soweit beide bekannt sind.
 */
export function marketFits(slab: Pick<Slab, "grade">, number: string | null, market: SlabMarket): boolean {
  if (slab.grade && market.grade && slab.grade !== market.grade) return false;
  const a = tail(number);
  const b = tail(market.number);
  return a === null || b === null || a === b;
}

/** Mittlerer Preis (Median) ab drei Verkäufen, ein einzelner Ausreißer zählt so kaum */
export function middlePrice(sales: SlabSale[]): number | null {
  if (sales.length < 3) return null;
  const p = sales.map((s) => s.usd).sort((a, b) => a - b);
  const m = Math.floor(p.length / 2);
  return p.length % 2 ? p[m] : (p[m - 1] + p[m]) / 2;
}
