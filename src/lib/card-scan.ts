import "server-only";
import { searchByCode, searchCards, searchJapanese } from "@/lib/cards";
import { CARD_LANGUAGES, type CardHit } from "@/lib/marketplace";
import { SET_CODES } from "@/lib/set-codes";

/**
 * KI-Kartenscanner: Ein Foto einer Pokémon-Karte wird von der Bilderkennung bei Cloudflare
 * gelesen (Name, Set-Kürzel, Nummer, Sprache). Danach suchen wir die Karte in der Kartendatenbank.
 * Das Foto wird dabei nicht gespeichert.
 *
 * Die KI ist austauschbar: Das Modell steht in CARD_SCAN_MODEL (sonst der Standard unten).
 */

/** Bilderkennung von Cloudflare ("AI" in wrangler.jsonc) */
export type AiBinding = { run(model: string, input: unknown): Promise<unknown> };

export const DEFAULT_SCAN_MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct";

export type ScanLanguage = (typeof CARD_LANGUAGES)[number];

/** Was die KI auf der Karte gelesen hat */
export type CardReading = {
  name: string | null;
  name_en: string | null;
  language: ScanLanguage | null;
  set_code: string | null;
  number: string | null;
};

export type ScanHit = CardHit & {
  /** Set-Kürzel für das Formular (z. B. "MEW"), falls bekannt */
  code: string | null;
};

export type ScanMatch = {
  reading: CardReading;
  hits: ScanHit[];
  /** true = Kürzel und Nummer passen genau zu einer Karte mit passendem Namen */
  sure: boolean;
};

const PROMPT = `You see a photo of one Pokémon trading card (it may be in a sleeve or toploader).
Read what is printed on the card and answer with JSON only, no other text:
{"name": string|null, "name_en": string|null, "language": string|null, "set_code": string|null, "number": string|null}
- name: the card name exactly as printed (any language or script)
- name_en: the official English name of this card, e.g. "Slowbro" for "Lahmus" or "ヤドラン"; keep suffixes like "ex", "V", "VMAX"
- language: language of the printed text: one of de, en, ja, ko, zh, fr, it, es, pt, other
- set_code: the small set code printed at the bottom (e.g. "MEW", "PAR", "SVI", "XY9", "sv4a"), without the language mark like "DE" or "EN"; null if not readable
- number: the collector number at the bottom, exactly as printed, e.g. "060/103", "SWSH284", "TG05/TG30"; null if not readable
If it is not a Pokémon card, answer {"name": null}.`;

/** Text aus der Antwort der KI holen (je nach Modell unterschiedlich verpackt) */
function responseText(out: unknown): string {
  if (typeof out === "string") return out;
  if (out && typeof out === "object") {
    const o = out as Record<string, unknown>;
    if (typeof o.response === "string") return o.response;
    if (o.response && typeof o.response === "object") return JSON.stringify(o.response);
    const choice = (o.choices as { message?: { content?: unknown } }[] | undefined)?.[0]?.message?.content;
    if (typeof choice === "string") return choice;
  }
  return "";
}

function clean(v: unknown, max: number, pattern?: RegExp): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/[\u0000-\u001f]/g, "").trim().slice(0, max);
  if (!s || /^(null|none|unknown|n\/a)$/i.test(s)) return null;
  if (pattern && !pattern.test(s)) return null;
  return s;
}

/** Antwort der KI prüfen und in eine sichere Form bringen. Unsinn wird zu null. */
export function parseReading(text: string): CardReading | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const lang = clean(raw.language, 10)?.toLowerCase().replace(/^(zh-.*|cn|tw)$/, "zh").replace(/^jp$/, "ja").replace(/^kr$/, "ko");
  const reading: CardReading = {
    name: clean(raw.name, 60),
    name_en: clean(raw.name_en, 60, /^[\p{L}\p{N} .'’:&é-]+$/u),
    language: lang && (CARD_LANGUAGES as readonly string[]).includes(lang) ? (lang as ScanLanguage) : null,
    set_code: clean(raw.set_code, 12, /^[A-Za-z0-9.-]+$/)?.toUpperCase() ?? null,
    number: clean(raw.number, 20, /^[A-Za-z0-9/-]+$/)?.toUpperCase() ?? null,
  };
  if (!reading.name && !reading.name_en && !reading.number) return null;
  return reading;
}

const DETAIL_PROMPT = `You see a close-up of the bottom edge of one Pokémon trading card (it may be in a sleeve).
The small print there contains the set code and the collector number. Answer with JSON only, no other text:
{"set_code": string|null, "number": string|null}
- set_code: the small set code (e.g. "MEW", "PAR", "SVI", "XY9", "sv4a"), without the language mark like "DE" or "EN"; null if not readable
- number: the collector number exactly as printed, e.g. "060/103", "SWSH284", "TG05/TG30"; null if not readable
Do not guess: if a character is not clearly readable, answer null for that field.`;

type ScanImage = { base64: string; mime: string };

async function ask(ai: AiBinding, model: string, prompt: string, image: ScanImage) {
  const out = await ai.run(model, {
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: prompt },
          { type: "image_url", image_url: { url: `data:${image.mime};base64,${image.base64}` } },
        ],
      },
    ],
    max_tokens: 120,
    temperature: 0,
  });
  return responseText(out);
}

/** Antwort zur Nahaufnahme des unteren Kartenrands prüfen: nur Kürzel und Nummer */
export function parseDetail(text: string): { set_code: string | null; number: string | null } | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const set_code = clean(raw.set_code, 12, /^[A-Za-z0-9.-]+$/)?.toUpperCase() ?? null;
  const number = clean(raw.number, 20, /^[A-Za-z0-9/-]+$/)?.toUpperCase() ?? null;
  return set_code || number ? { set_code, number } : null;
}

/**
 * Foto an die KI schicken und die gelesenen Angaben zurückbekommen.
 * Mit Nahaufnahme des unteren Rands (detail) liest eine zweite Anfrage gleichzeitig Kürzel und Nummer –
 * die winzige Schrift dort ist auf dem Foto der ganzen Karte oft zu klein.
 */
export async function readCard(ai: AiBinding, image: ScanImage, model = DEFAULT_SCAN_MODEL, detail?: ScanImage | null) {
  const [main, extra] = await Promise.all([
    ask(ai, model, PROMPT, image),
    detail ? ask(ai, model, DETAIL_PROMPT, detail).catch(() => "") : Promise.resolve(""),
  ]);
  return mergeDetail(parseReading(main), parseDetail(extra));
}

/**
 * Kürzel und Nummer aus der Nahaufnahme haben Vorrang vor dem ganzen Foto.
 * Ohne erkannte Karte auf dem ganzen Foto bleibt es bei „nicht erkannt“ (z. B. leere Kartenrutsche).
 */
export function mergeDetail(reading: CardReading | null, detail: { set_code: string | null; number: string | null } | null): CardReading | null {
  if (!reading || !detail?.number) return reading;
  return { ...reading, number: detail.number, set_code: detail.set_code ?? reading.set_code };
}

/**
 * Karte lesen und in der Kartendatenbank suchen.
 * Ganzes Foto (klein, für Name und Sprache) und Nahaufnahme des unteren Rands (Kürzel und Nummer)
 * gehen gleichzeitig an die KI: Kleine Bilder sind für die KI schneller, und keiner wartet auf den anderen.
 * Passt die Nummer aus der Nahaufnahme nicht eindeutig, wird auch die Lesung vom ganzen Foto probiert.
 * Ergebnis null: keine Karte zu erkennen (z. B. leere Kartenrutsche).
 */
export async function readAndMatch(ai: AiBinding, image: ScanImage, model = DEFAULT_SCAN_MODEL, detail?: ScanImage | null): Promise<ScanMatch | null> {
  const [main, extra] = await Promise.all([
    ask(ai, model, PROMPT, image),
    detail ? ask(ai, model, DETAIL_PROMPT, detail).catch(() => "") : Promise.resolve(""),
  ]);
  const reading = parseReading(main);
  if (!reading) return null;
  const merged = mergeDetail(reading, parseDetail(extra)) ?? reading;
  const first = await matchReading(merged).catch((): ScanMatch => ({ reading: merged, hits: [], sure: false }));
  if (first.sure || (merged.number === reading.number && merged.set_code === reading.set_code)) return first;
  const second = await matchReading(reading).catch(() => null);
  if (second && (second.sure || (second.hits.length > 0 && first.hits.length === 0))) return second;
  return first;
}

const setCodeById = new Map(SET_CODES.map((s) => [s.id, s.code]));

/** Set-Kürzel zu einer Karten-Kennung: "sv03.5-199" → "MEW" */
export function codeForCardId(id: string) {
  const i = id.lastIndexOf("-");
  return i > 0 ? (setCodeById.get(id.slice(0, i)) ?? null) : null;
}

const simplify = (s: string | null) => (s ?? "").toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "");

/** Asiatische Karten haben eigene Sets und Nummern (japanische sucht matchReading in einer eigenen Liste) */
const ASIAN = new Set(["ja", "ko", "zh"]);
const MAX_HITS = 6;

/** Gelesene Angaben in der Kartendatenbank suchen: erst über Kürzel und Nummer, sonst über den Namen */
export async function matchReading(reading: CardReading): Promise<ScanMatch> {
  const withCode = (h: CardHit): ScanHit => ({ ...h, code: codeForCardId(h.id) });
  const names = [simplify(reading.name), simplify(reading.name_en)].filter(Boolean);
  const nameFits = (h: CardHit) => names.some((n) => [simplify(h.name), simplify(h.name_en)].some((x) => x && (x === n || x.startsWith(n) || n.startsWith(x))));

  const asian = reading.language ? ASIAN.has(reading.language) : false;
  // Japanische Karten: eigene Sets mit eigenem Kürzel ("SV4a") und eigener Nummer
  if (reading.language === "ja" && reading.set_code && reading.number) {
    const found = await searchJapanese(reading.set_code, reading.number).catch(() => []);
    if (found.length > 0) {
      // Erst mit dem japanischen Namen vergleichen, dann den englischen Namen zur Anzeige ergänzen
      found.sort((a, b) => Number(nameFits(b)) - Number(nameFits(a)));
      const sure = found.length === 1 || (nameFits(found[0]) && !nameFits(found[1]));
      const hits = found.map((h) => ({ ...withCode(h), code: reading.set_code, name_en: reading.name_en }));
      return { reading, hits: hits.slice(0, MAX_HITS), sure };
    }
  }
  if (!asian && reading.set_code && reading.number) {
    const found = await searchByCode(reading.set_code, reading.number).catch(() => null);
    const hits = (found?.hits ?? []).map(withCode);
    if (hits.length > 0) {
      // Passt der Name, steht die Karte vorne
      hits.sort((a, b) => Number(nameFits(b)) - Number(nameFits(a)));
      const sure = hits.length === 1 ? names.length === 0 || nameFits(hits[0]) : nameFits(hits[0]) && !nameFits(hits[1]);
      return { reading, hits: hits.slice(0, MAX_HITS), sure };
    }
  }

  // Über den Namen suchen (englischer Name klappt für alle Sprachen, der gedruckte für Deutsch)
  const queries = [...new Set([reading.name_en, asian ? null : reading.name].filter((x): x is string => !!x))];
  const number = !asian && reading.number ? reading.number.split("/")[0] : null;
  const seen = new Map<string, ScanHit>();
  for (const q of queries) {
    const list = await searchCards(number ? `${q} ${number}` : q).catch(() => []);
    const fallback = number && list.length === 0 ? await searchCards(q).catch(() => []) : [];
    for (const h of [...list, ...fallback]) if (!seen.has(h.id)) seen.set(h.id, withCode(h));
    if (seen.size >= MAX_HITS) break;
  }
  return { reading, hits: [...seen.values()].slice(0, MAX_HITS), sure: false };
}
