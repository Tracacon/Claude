import "server-only";
import { searchCards, searchJapanese, searchPrinted } from "@/lib/cards";
import { DETAIL_PROMPT, PROMPT, mergeDetail, parseDetail, parseReading, responseText, type CardReading } from "@/lib/card-reading";
import type { CardHit } from "@/lib/marketplace";
import { officialPokemonJapanCard } from "@/lib/pokemon-japan";
import { SET_CODES } from "@/lib/set-codes";

export { mergeDetail, parseDetail, parseReading, type CardReading, type ScanLanguage } from "@/lib/card-reading";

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






type ScanImage = { base64: string; mime: string };

/** Eine Frage zu einem Bild stellen (auch für das Etikett von Slabs, siehe slab.ts) */
export async function askAboutImage(ai: AiBinding, model: string, prompt: string, image: ScanImage) {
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


/**
 * Foto an die KI schicken und die gelesenen Angaben zurückbekommen.
 * Mit Nahaufnahme des unteren Rands (detail) liest eine zweite Anfrage gleichzeitig Kürzel und Nummer –
 * die winzige Schrift dort ist auf dem Foto der ganzen Karte oft zu klein.
 */
export async function readCard(ai: AiBinding, image: ScanImage, model = DEFAULT_SCAN_MODEL, detail?: ScanImage | null) {
  const [main, extra] = await Promise.all([
    askAboutImage(ai, model, PROMPT, image),
    detail ? askAboutImage(ai, model, DETAIL_PROMPT, detail).catch(() => "") : Promise.resolve(""),
  ]);
  return mergeDetail(parseReading(main), parseDetail(extra));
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
    askAboutImage(ai, model, PROMPT, image),
    detail ? askAboutImage(ai, model, DETAIL_PROMPT, detail).catch(() => "") : Promise.resolve(""),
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
export function codeForCardId(id: string, japanSet?: string | null) {
  const official = officialPokemonJapanCard(id);
  if (official) return official.set;
  // Japanische Karten von pokemon-card.com: Kürzel steht im Katalog (Pfad des Kartenbilds)
  if (/^jp-\d+$/.test(id)) return japanSet ?? null;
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
    const found = await searchPrinted(reading.set_code, reading.number).catch(() => null);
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
  // Mit Gesamtzahl („001/078“) sucht die Kartendatenbank nur in Sets dieser Größe; sonst nur mit der Nummer, dann nur mit dem Namen
  const withTotal = !asian && reading.number?.includes("/") ? reading.number : null;
  // Beide Namen (englisch, gedruckt) gleichzeitig suchen – jede Suche wartet sonst auf die Kartendatenbank
  const lists = await Promise.all(
    queries.map(async (q) => {
      const exactList = withTotal ? await searchCards(`${q} ${withTotal}`).catch(() => []) : [];
      const list = exactList.length > 0 ? exactList : await searchCards(number ? `${q} ${number}` : q).catch(() => []);
      const fallback = number && list.length === 0 ? await searchCards(q).catch(() => []) : [];
      return [...list, ...fallback];
    }),
  );
  const seen = new Map<string, ScanHit>();
  for (const h of lists.flat()) if (!seen.has(h.id) && seen.size < MAX_HITS * 2) seen.set(h.id, withCode(h));
  // Nummer mit Gesamtzahl („001/078“) gelesen: Die Karte, deren Nummer genau so lautet und deren Name passt, kommt nach vorn.
  // Das trennt gleiche Nummern verschiedener Sets, auch wenn das Kürzel fehlt oder falsch gelesen wurde (z. B. „F“ statt Set).
  const full = asian ? null : fullNumber(reading.number);
  const hits = [...seen.values()];
  const exact = (h: ScanHit) => Boolean(full) && fullNumber(h.number) === full && nameFits(h);
  hits.sort((a, b) => Number(exact(b)) - Number(exact(a)));
  return { reading, hits: hits.slice(0, MAX_HITS), sure: hits.filter(exact).length === 1 };
}

/** Nummer mit Gesamtzahl ohne führende Nullen („001/078“ → „1/78“); ohne Gesamtzahl null */
function fullNumber(n: string | null | undefined): string | null {
  const [a, b] = (n ?? "").toUpperCase().split("/");
  if (!a || !b) return null;
  const strip = (x: string) => x.trim().replace(/^([A-Z]*)0*(\d+)$/, "$1$2");
  return `${strip(a)}/${strip(b)}`;
}
