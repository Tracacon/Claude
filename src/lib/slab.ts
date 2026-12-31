/**
 * Slabs (bewertete Karten im versiegelten Halter) im Preis-Check: Angaben vom Etikett, Links zu verkauften
 * Artikeln bei eBay und zur Prüfseite der Bewertungsfirma. Ohne Abhängigkeiten zum Server (läuft auch im Browser und in Tests).
 */
import { numberFits, pickByNumber } from "./card-number-match.ts";

export const SLAB_COMPANIES = ["PSA", "BGS", "CGC", "SGC", "TAG", "ACE"] as const;
export type SlabCompany = (typeof SLAB_COMPANIES)[number];

/** Angaben zum Slab; name und number stehen so auf dem Etikett und helfen, die Karte zu finden */
export type Slab = {
  company: SlabCompany;
  /** Note wie „10“ oder „9.5“ (mit Punkt); null = nicht gelesen */
  grade: string | null;
  /** Nummer des Zertifikats */
  cert: string | null;
  name: string | null;
  number: string | null;
  /** Sprache der Karte, falls sie auf dem Etikett steht (z. B. „JAPANESE“) */
  language: string | null;
};

/** Anweisung an die KI: nur das Etikett, nichts raten */
export const LABEL_PROMPT = `You see the area above a trading card in a photo. If the card is professionally graded, this area shows the printed label of the sealed holder (slab).
Answer with JSON only, no other text:
{"company": string|null, "grade": string|null, "cert": string|null, "name": string|null, "number": string|null, "language": string|null}
- company: the grading company printed on the label, one of PSA, BGS (Beckett), CGC, SGC, TAG, ACE; null if there is no such label
- grade: the overall grade as a number, not a subgrade; null if not readable
- cert: the certification number printed on the label; null if not readable
- name: the name of the card printed on the label, without set, year and rarity; null if not readable
- number: the collector number of the card printed on the label, without "#"; null if not readable
- language: only if the label names a language of the card, one of de, en, ja, ko, zh, fr, it, es, pt; otherwise null
Do not guess. If you do not clearly see the label of a grading company, answer {"company": null}.`;

const GRADES = new Set(["10", "9.5", "9", "8.5", "8", "7.5", "7", "6.5", "6", "5.5", "5", "4.5", "4", "3.5", "3", "2.5", "2", "1.5", "1"]);
/** Noten zur Auswahl: PSA kennt oben nur ganze Noten, die anderen auch halbe */
const WHOLE = ["10", "9", "8", "7", "6", "5", "4", "3", "2", "1"];
const HALF = ["10", "9.5", "9", "8.5", "8", "7.5", "7", "6.5", "6", "5"];
const LABEL_LANGUAGES = new Set(["de", "en", "ja", "ko", "zh", "fr", "it", "es", "pt"]);

export function gradesFor(company: SlabCompany, current: string | null): string[] {
  const list = company === "PSA" ? WHOLE : HALF;
  return current && !list.includes(current) ? [...list, current].sort((a, b) => Number(b) - Number(a)) : list;
}

/** Note in einheitliche Form bringen: „9,5“ → „9.5“, „10.0“ → „10“, „GEM MT 10“ → „10“. Unsinn → null */
export function cleanGrade(v: unknown): string | null {
  const m = String(v ?? "").replace(",", ".").match(/(?<![\d.])(\d{1,2}(?:\.\d)?)(?![\d.])/);
  if (!m) return null;
  const g = String(Number(m[1]));
  return GRADES.has(g) ? g : null;
}

/** Nummer des Zertifikats: Leerzeichen und Striche weg; nur Buchstaben (TAG) und Ziffern, mindestens 5 Ziffern */
export function cleanCert(v: unknown): string | null {
  const s = String(v ?? "").replace(/[\s#-]/g, "").toUpperCase();
  return /^[A-Z0-9]{5,14}$/.test(s) && (s.match(/\d/g)?.length ?? 0) >= 5 ? s : null;
}

function companyOf(v: unknown): SlabCompany | null {
  const s = String(v ?? "").toUpperCase();
  if (/BECKETT/.test(s)) return "BGS";
  return SLAB_COMPANIES.find((c) => new RegExp(`\\b${c}\\b`).test(s)) ?? null;
}

const text = (v: unknown, max: number) => {
  const s = typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
  return s && !/^(null|none|unknown|n\/a)$/i.test(s) ? s : null;
};

/**
 * Antwort der KI zum Etikett prüfen. Ein Slab ist es nur mit bekannter Firma und dazu Zertifikatsnummer oder
 * Note samt Kartenname. Sonst null: Dann bleibt es beim normalen Preis-Check.
 */
export function parseLabel(answer: string): Slab | null {
  const from = answer.indexOf("{");
  const to = answer.lastIndexOf("}");
  if (from < 0 || to <= from) return null;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(answer.slice(from, to + 1));
  } catch {
    return null;
  }
  const company = companyOf(raw.company);
  if (!company) return null;
  const language = String(raw.language ?? "").toLowerCase();
  const slab: Slab = {
    company,
    grade: raw.grade == null ? null : cleanGrade(raw.grade),
    cert: raw.cert == null ? null : cleanCert(raw.cert),
    name: text(raw.name, 60),
    number: text(raw.number, 20)?.replace(/^#/, "").trim() || null,
    language: LABEL_LANGUAGES.has(language) ? language : null,
  };
  return slab.cert || (slab.grade && slab.name) ? slab : null;
}

/** Eingabe „Karte und Note“ zerlegen: „Glurak ex 199/165, Note 9,5“ → Karte und Note */
export function parseCardAndGrade(input: string): { card: string; grade: string | null } {
  const s = input.replace(/\s+/g, " ").trim().slice(0, 100);
  const m = s.match(/[\s,;]*\b(?:note|grade|psa|bgs|cgc|sgc|tag|ace)\s*:?\s*(\d{1,2}(?:[.,]\d)?)(?![\d/])\s*$/i);
  const grade = m ? cleanGrade(m[1]) : null;
  return grade ? { card: s.slice(0, m!.index).trim(), grade } : { card: s, grade: null };
}

/** Verkaufte Artikel bei eBay.de zu Firma, Note und Karte */
export function ebaySoldUrl(slab: Pick<Slab, "company" | "grade">, card: string): string {
  const q = [slab.company, slab.grade, card].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  return `https://www.ebay.de/sch/i.html?${new URLSearchParams({ _nkw: q, LH_Sold: "1", LH_Complete: "1" })}`;
}

/**
 * Prüfseite der Bewertungsfirma. direct = öffnet gleich diesen Slab; sonst muss man die Nummer dort eintippen
 * (für diese Firmen ist keine feste Adresse je Nummer belegt).
 */
export function certUrl(slab: Pick<Slab, "company" | "cert">): { href: string; direct: boolean } {
  const n = slab.cert ? encodeURIComponent(slab.cert) : null;
  switch (slab.company) {
    case "PSA":
      return n ? { href: `https://www.psacard.com/cert/${n}`, direct: true } : { href: "https://www.psacard.com/cert", direct: false };
    case "CGC":
      return n ? { href: `https://www.cgccards.com/certlookup/${n}/`, direct: true } : { href: "https://www.cgccards.com/certlookup/", direct: false };
    case "BGS":
      return { href: "https://www.beckett.com/grading", direct: false };
    case "SGC":
      return { href: "https://gosgc.com/", direct: false };
    case "TAG":
      return { href: "https://taggrading.com/", direct: false };
    case "ACE":
      return { href: "https://acegrading.com/auth", direct: false };
  }
}

type Hit = { id: string; name: string; name_en: string | null; number: string };

/**
 * Treffer der Kartenerkennung mit dem Etikett abgleichen: Die Karte mit Nummer und Name vom Etikett kommt nach vorn.
 * Passt keine der Karten zur Nummer auf dem Etikett, soll man nachsehen (sure = false).
 */
export function applyLabel<H extends Hit, M extends { hits: H[]; sure: boolean }>(match: M, slab: Slab): M {
  if (!slab.number || match.hits.length === 0) return match;
  const reading = { number: slab.number, name: slab.name, name_en: slab.name };
  // Das Etikett ist englisch: Trainer-Karten und Energien passen nur über den englischen Namen
  const byName = (name: (h: H) => string) => pickByNumber(match.hits.map((h) => ({ ref: h.id, number: h.number, name: name(h), hit: h })), reading);
  const pick = byName((h) => h.name) ?? byName((h) => h.name_en ?? h.name);
  if (pick) {
    const same = match.hits.filter((h) => numberFits(h.number, slab.number));
    return { ...match, hits: [pick.hit, ...match.hits.filter((h) => h !== pick.hit)], sure: same.length === 1 || (match.sure && match.hits[0] === pick.hit) };
  }
  return numberFits(match.hits[0].number, slab.number) ? match : { ...match, sure: false };
}

/** 80, 90 und 100 % eines eingetippten Preises („1.250,50“), null = keine brauchbare Zahl */
export function haggle(price: string): { percent: number; value: number }[] | null {
  const s = price.replace(/[\s€]/g, "");
  // Deutsch: Punkt trennt Tausender, Komma die Cent. „120.50“ (Punkt mit 1 oder 2 Stellen) gilt auch als Cent
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, "") : s);
  if (!s || !Number.isFinite(n) || n <= 0 || n > 10_000_000) return null;
  return [80, 90, 100].map((percent) => ({ percent, value: Math.round(n * percent) / 100 }));
}

// --- Etikett im Foto finden (auf dem Handy, kostenlos) ---------------------------------------

/** Breite des kleinen Graustufenbilds, in dem nach Schrift gesucht wird */
export const LABEL_CHECK_W = 240;

/** Bereich über der Karte, in dem beim Slab das Etikett sitzt (box = gefundene Karte, frame = Rahmen ohne Umriss) */
export function labelArea(card: { x: number; y: number; w: number; h: number }, found: boolean, width: number, height: number) {
  const from = found ? card.y - card.h * 0.46 : card.y - card.h * 0.1;
  const to = found ? card.y + card.h * 0.02 : card.y + card.h * 0.34;
  const side = found ? 0.16 : 0.1;
  const x = Math.max(0, card.x - card.w * side);
  const y = Math.max(0, from);
  const w = Math.min(width, card.x + card.w * (1 + side)) - x;
  const h = Math.min(height, to) - y;
  // Zu wenig Platz über der Karte: Da passt kein Etikett hinein (es sitzt etwa ein Drittel der Kartenhöhe darüber)
  return w > 0 && h >= card.h * 0.3 ? { x, y, w, h } : null;
}

/** Anteil der Bildpunkte mit deutlichem Hell-Dunkel-Wechsel nebeneinander: Schrift hat viele, Tisch und Hand kaum welche */
export function textShare(gray: ArrayLike<number>, w: number, h: number): number {
  let n = 0;
  for (let y = 0; y < h; y++) for (let x = 1; x < w; x++) if (Math.abs(gray[y * w + x] - gray[y * w + x - 1]) > 24) n++;
  return h > 0 && w > 1 ? n / (h * (w - 1)) : 0;
}

/** Ab diesem Anteil lohnt es sich, nach einem Etikett zu fragen */
export const LABEL_MIN_TEXT = 0.03;
