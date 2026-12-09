import { BANDAI_ENGLISH_ORIGIN, BANDAI_JAPAN_ORIGIN, bandaiImage, catalogId, type CatalogCard } from "../../src/lib/card-catalog.ts";
import { fetchWithRetry, mapLimit } from "./quellen.ts";

/** Offizielle Kartenlisten von Bandai: japanisch und englisch (gleicher Aufbau) */
const REGIONS = {
  ja: { list: `${BANDAI_JAPAN_ORIGIN}/cardlist/`, ref: "bandai-ja" },
  en: { list: `${BANDAI_ENGLISH_ORIGIN}/cardlist/`, ref: "bandai-en" },
} as const;
type Region = keyof typeof REGIONS;

type Series = { id: string; set: string; name: string; selected: boolean };

function htmlText(html: string): string {
  return html
    .replace(/&(?:lt;|#60;)br\b[^<]*?(?:&gt;|#62;)/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(amp|quot|apos|#39);/g, (entity) => entity === "&amp;" ? "&" : entity === "&quot;" ? '"' : "'")
    .replace(/\s+/g, " ")
    .trim();
}

function seriesOptions(html: string): Series[] {
  const select = html.match(/<select\b[^>]*\bid="series"[^>]*>([\s\S]*?)<\/select>/i)?.[1] ?? "";
  return Array.from(select.matchAll(/<option\s+value="(\d{6})"([^>]*)>([\s\S]*?)<\/option>/gi), ([, id, attrs, label]) => {
    const name = htmlText(label);
    return { id, set: name.match(/(?:【|\[)([A-Z0-9-]+)(?:】|\])$/)?.[1] ?? id, name, selected: /\bselected\b/i.test(attrs) };
  });
}

/** Eine Kartenkennung pro offizieller Illustration. Gleich nummerierte Parallelkarten bleiben erhalten. */
export function parseBandaiJapanList(html: string, seriesId: string, region: Region = "ja"): CatalogCard[] {
  const series = seriesOptions(html).find((item) => item.id === seriesId && item.selected);
  if (!series) throw new Error(`Bandai: Liste ${seriesId} fehlt in der Antwort`);
  const cards = new Map<string, CatalogCard>();
  const entries = html.matchAll(/<dl\s+class="modalCol"[^>]*>([\s\S]*?)<\/dl>/gi);
  for (const [, entry] of entries) {
    const number = htmlText(entry.match(/<div class="infoCol">\s*<span>([^<]*)<\/span>/i)?.[1] ?? "");
    const name = htmlText(entry.match(/<div class="cardName">([\s\S]*?)<\/div>/i)?.[1] ?? "");
    const file = entry.match(/data-src="(?:\.\.)?\/images\/cardlist\/card\/([^"?]+)(?:\?[^"]*)?"/i)?.[1] ?? "";
    const ref = `${REGIONS[region].ref}:${file}`;
    const image = bandaiImage(ref);
    if (!number || !name || !image) throw new Error(`Bandai: unvollständiger Karteneintrag in Liste ${seriesId}`);
    const id = catalogId("onepiece", region, file.replace(/\.png$/, ""));
    cards.set(id, { id, game: "onepiece", lang: region, ref, set: series.set, setName: series.name, number, name, image });
  }
  if (cards.size === 0) throw new Error(`Bandai: keine Karten in Liste ${seriesId}`);
  return [...cards.values()];
}

async function listHtml(url: string) {
  const response = await fetchWithRetry(url);
  if (!response.ok) throw new Error(`Bandai: Antwort ${response.status} für ${url}`);
  return response.text();
}

export async function onePieceJapanCards(region: Region = "ja") {
  const CARD_LIST = REGIONS[region].list;
  const overview = await listHtml(CARD_LIST);
  const series = seriesOptions(overview);
  if (series.length === 0) throw new Error("Bandai: keine Produktlisten gefunden");
  const pages = await mapLimit(series, 3, async (item) => {
    try {
      const html = item.selected ? overview : await listHtml(`${CARD_LIST}?series=${item.id}`);
      return parseBandaiJapanList(html, item.id, region);
    } catch (error) {
      console.warn(error instanceof Error ? error.message : String(error));
      return null;
    }
  });
  const cards = new Map<string, CatalogCard>();
  for (const page of pages) {
    for (const card of page ?? []) {
      if (!cards.has(card.id)) cards.set(card.id, card);
    }
  }
  return { cards: [...cards.values()], complete: pages.every((page) => page !== null), lists: pages.filter(Boolean).length, totalLists: pages.length };
}
