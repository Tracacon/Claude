/**
 * Alle japanischen Pokémon-Karten von der offiziellen Kartensuche (pokemon-card.com).
 *
 * 1. Kartenliste: rund 600 Seiten mit Kennung, Name und Bild (Set-Kürzel steht im Bildpfad).
 * 2. Nummer ("034/175"): steht nur auf der Detailseite jeder Karte. Wird nach und nach geholt und im
 *    Zwischenspeicher gemerkt (.katalog/pokemon-japan.json), damit jede Seite nur einmal geladen wird.
 *    Karten ohne Nummer kommen trotzdem in den Katalog (der Bildvergleich braucht nur das Bild).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { CatalogCard } from "../../src/lib/card-catalog.ts";
import { POKEMON_JAPAN_ORIGIN, officialJapanCard, parseJapanDetail } from "../../src/lib/pokemon-japan.ts";
import { fetchWithRetry, mapLimit } from "./quellen.ts";

const LIST = `${POKEMON_JAPAN_ORIGIN}/card-search/resultAPI.php?keyword=&se_ta=&regulation_sidebar_form=all&pg=&illust=&sm_and_keyword=true&page=`;

type ListPage = { result?: number; maxPage?: number; hitCnt?: number; cardList?: { cardID?: string; cardThumbFile?: string; cardNameViewText?: string; cardNameAltText?: string }[] };

/** Eine Seite der Kartenliste in Katalogkarten umwandeln (ohne Nummer) */
export function parseJapanList(page: ListPage): CatalogCard[] {
  const out: CatalogCard[] = [];
  for (const c of page.cardList ?? []) {
    const name = (c.cardNameViewText || c.cardNameAltText || "").replace(/<[^>]*>/g, "").trim();
    const card = c.cardID && c.cardThumbFile ? officialJapanCard(c.cardID, c.cardThumbFile, name.slice(0, 120), "") : null;
    if (card) out.push(card);
  }
  return out;
}

async function getPage(n: number): Promise<ListPage | null> {
  const res = await fetchWithRetry(`${LIST}${n}`);
  if (!res.ok) return null;
  try {
    return (await res.json()) as ListPage;
  } catch {
    return null;
  }
}

type Numbers = Record<string, string>;

function loadNumbers(file: string): Numbers {
  try {
    return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Numbers) : {};
  } catch {
    return {};
  }
}

export async function pokemonJapanOfficialCards(opts: {
  cacheFile: string;
  detailUntil: number;
  /** Nummer aus einer anderen Quelle (spart die Detailseite) */
  numberFor?: (card: CatalogCard) => string | undefined;
  log: (s: string) => void;
}) {
  const first = await getPage(1);
  if (!first?.cardList || !first.maxPage) throw new Error("Pokémon Japan: Kartenliste nicht lesbar");
  const pages = Array.from({ length: first.maxPage - 1 }, (_, i) => i + 2);
  const rest = await mapLimit(pages, 3, (n) => getPage(n).catch(() => null));
  const complete = rest.every((p) => p?.cardList);
  const byId = new Map<string, CatalogCard>();
  for (const p of [first, ...rest]) for (const c of parseJapanList(p ?? {})) byId.set(c.id, c);

  // Nummern: aus dem Zwischenspeicher, fehlende von den Detailseiten (bis zur Zeitgrenze)
  const numbers = loadNumbers(opts.cacheFile);
  let fromOther = 0;
  for (const c of byId.values()) {
    if (numbers[c.id]) continue;
    const n = opts.numberFor?.(c);
    if (n) {
      numbers[c.id] = n;
      fromOther++;
    }
  }
  const missing = [...byId.values()].filter((c) => !(c.id in numbers));
  let loaded = 0;
  let failed = 0;
  const started = Date.now();
  for (let i = 0; i < missing.length && Date.now() < opts.detailUntil; i += 200) {
    const chunk = missing.slice(i, i + 200);
    await mapLimit(chunk, 4, async (c) => {
      const officialId = c.id.replace(/^pk:ja:jp-/, "");
      try {
        const res = await fetchWithRetry(`${POKEMON_JAPAN_ORIGIN}/card-search/details.php/card/${officialId}/regu/all`);
        if (!res.ok) {
          failed++;
          return;
        }
        const detail = parseJapanDetail(officialId, await res.text());
        if (detail) {
          numbers[c.id] = detail.number;
          loaded++;
        }
      } catch {
        failed++; // nächster Lauf versucht es wieder
      }
    });
    writeFileSync(opts.cacheFile, JSON.stringify(numbers));
  }
  const cards = [...byId.values()].map((c) => ({ ...c, number: numbers[c.id] ?? "" }));
  const withNumber = cards.filter((c) => c.number).length;
  const minutes = ((Date.now() - started) / 60_000).toFixed(1);
  opts.log(`- Pokémon (ja, pokemon-card.com): ${cards.length} von ${first.hitCnt ?? "?"} Karten · mit Nummer ${withNumber} (aus TCGdex ${fromOther}, Detailseiten ${loaded} in ${minutes} min, Fehler ${failed})${complete ? "" : " · Liste unvollständig"}`);
  return { cards, complete: complete && cards.length > 0 };
}
