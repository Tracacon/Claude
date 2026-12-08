/**
 * KI-Lesung einer Karte: Anweisungen an die KI und Prüfen der Antworten.
 * Ohne Abhängigkeiten zum Server, damit auch das Messprogramm (scripts/scanner-messung) sie nutzen kann.
 */
import { CARD_LANGUAGES } from "./marketplace.ts";

export type ScanLanguage = (typeof CARD_LANGUAGES)[number];

/** Was die KI auf der Karte gelesen hat */
export type CardReading = {
  name: string | null;
  name_en: string | null;
  language: ScanLanguage | null;
  set_code: string | null;
  number: string | null;
};

export const PROMPT = `You see a photo of one Pokémon trading card (it may be in a sleeve or toploader).
Read what is printed on the card and answer with JSON only, no other text:
{"name": string|null, "name_en": string|null, "language": string|null, "set_code": string|null, "number": string|null}
- name: the card name exactly as printed (any language or script)
- name_en: the official English name of this card, e.g. "Slowbro" for "Lahmus" or "ヤドラン"; keep suffixes like "ex", "V", "VMAX"
- language: language of the printed text: one of de, en, ja, ko, zh, fr, it, es, pt, other
- set_code: the small set code printed at the bottom (e.g. "MEW", "PAR", "SVI", "XY9", "sv4a"), without the language mark like "DE" or "EN"; null if not readable
- number: the collector number at the bottom, exactly as printed, e.g. "060/103", "SWSH284", "TG05/TG30"; null if not readable
If it is not a Pokémon card, answer {"name": null}.`;

export const DETAIL_PROMPT = `You see a close-up of the bottom edge of one Pokémon trading card (it may be in a sleeve).
The small print there contains the set code and the collector number. Answer with JSON only, no other text:
{"set_code": string|null, "number": string|null}
- set_code: the small set code (e.g. "MEW", "PAR", "SVI", "XY9", "sv4a"), without the language mark like "DE" or "EN"; null if not readable
- number: the collector number exactly as printed, e.g. "060/103", "SWSH284", "TG05/TG30"; null if not readable
Do not guess: if a character is not clearly readable, answer null for that field.`;

/** Text aus der Antwort der KI holen (je nach Modell unterschiedlich verpackt) */
export function responseText(out: unknown): string {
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
 * Kürzel und Nummer aus der Nahaufnahme haben Vorrang vor dem ganzen Foto.
 * Ohne erkannte Karte auf dem ganzen Foto bleibt es bei „nicht erkannt“ (z. B. leere Kartenrutsche).
 */
export function mergeDetail(reading: CardReading | null, detail: { set_code: string | null; number: string | null } | null): CardReading | null {
  if (!reading || !detail?.number) return reading;
  return { ...reading, number: detail.number, set_code: detail.set_code ?? reading.set_code };
}
