/**
 * Bilder für Pokémon-Karten, die bei TCGdex kein Bild haben (z. B. neue Promos, Trainer-Kits, McDonald's,
 * Dragon Majesty, Ancient Mew). Ohne Bild kann eine Karte nicht in den Katalog – der Scanner fände sie nie.
 *
 * Gesucht wird der Reihe nach (jede Adresse wird vorher geprüft, ob dort wirklich ein Bild liegt):
 * 1. pokemontcg.io mit gleichem Set-Kürzel (bisheriger Weg, vor allem alte Promos)
 * 2. Limitless TCG (offizielles Set-Kürzel von TCGdex, z. B. MEP_001; deutsche Karten zuerst mit deutschem Bild)
 * 3. Scrydex (Bilder von pokemontcg.io, auch neue Sets; Set über die Liste von pokemontcg.io zugeordnet)
 * 4. TCGdex-Bild derselben Karte in einer anderen Sprache (gleiches Motiv; z. B. Trainer-Kits, McDonald's)
 * 5. Von Hand eingetragene Einzelfälle (EINZELBILDER)
 *
 * Was danach noch ohne Bild ist, steht im Bericht des Laufs – so fällt jede Lücke auf.
 */
import { catalogId, type CatalogCard, type CatalogLang } from "../../src/lib/card-catalog.ts";
import { POKEMONTCG_SETS, USER_AGENT, KLASSISCHE_SAMMLUNG, cardNumber, mapLimit, pokemontcgImage, type TcgdexSet } from "./quellen.ts";

const LIMITLESS = "https://limitlesstcg.nyc3.digitaloceanspaces.com/tpci";
const SCRYDEX = "https://images.scrydex.com/pokemon";
const PTCG_SETS = "https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/master/sets/en.json";

/** Einzelne Karten, die keine der Quellen hat (TCGdex-Kennung → Bild) */
export const EINZELBILDER: Record<string, string> = {
  // Ancient Mew (Kinofilm-Promo 2000)
  "miscp-001": "https://pkmncards.com/wp-content/uploads/miscellaneous.ancient-mew-1.jpg",
};

/** Andere TCGdex-Sprachen, deren Bild derselben Karte genommen wird (Motiv gleich, nur die Schrift anders) */
const OTHER_LANGS: Partial<Record<CatalogLang, string[]>> = { en: ["de", "fr", "es", "it", "pt"], de: ["en", "fr", "es", "it", "pt"] };

const simple = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "");

type PtcgSet = { id: string; name: string; releaseDate?: string; total?: number };
type PtcgCardBrief = { name: string; number: string; images?: { large?: string } };
const PTCG_CARDS = "https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/master/cards/en";

/** Sets, die bei TCGdex und pokemontcg.io unterschiedlich aufgeteilt oder benannt sind */
const PTCG_SET_ALIAS: Record<string, string> = {
  exu: "ex10", // Icognito-Sammlung steht bei pokemontcg.io im Set Unseen Forces (Nummern A–Z, !, ?)
  cel25cc: "cel25c",
  "swsh12.5gg": "swsh12pt5gg",
  "swsh4.5sv": "swsh45sv",
  "tk-ex-latia": "tk1a",
  "tk-ex-latio": "tk1b",
  "tk-ex-p": "tk2a",
  "tk-ex-m": "tk2b",
};

/** Nummer ohne führende Nullen: "H01" → "H1", "CC013" → "CC13", "013" → "13" */
const noKey = (n: string) => n.split("/")[0].toUpperCase().replace(/^([A-Z]*)0*(\d)/, "$1$2");

/**
 * Bild aus den Daten von pokemontcg.io: Karte im zugeordneten Set über Nummer und Name finden.
 * Gleiche Nummer und gleicher Name → sicher; nur die Nummer (deutsche Namen) oder nur der Name, wenn eindeutig.
 */
export function ptcgCardImage(cards: readonly PtcgCardBrief[], name: string, localId: string, lang: CatalogLang): string | null {
  const byNo = cards.filter((c) => noKey(c.number) === noKey(localId));
  const both = byNo.filter((c) => simple(c.name) === simple(name));
  if (both.length === 1) return both[0].images?.large ?? null;
  if (lang !== "en" && byNo.length === 1) return byNo[0].images?.large ?? null;
  if (byNo.length === 0) {
    const byName = cards.filter((c) => simple(c.name) === simple(name));
    if (byName.length === 1) return byName[0].images?.large ?? null;
  }
  return null;
}

/**
 * Größe des Bildes unter der Adresse in Bytes (0 = kein Bild). Lädt nur die ersten Bytes;
 * die Gesamtgröße steht in „Content-Range“ (z. B. „bytes 0-1023/275368“).
 */
export async function imageSize(url: string): Promise<number> {
  for (let i = 0; i < 2; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Range: "bytes=0-1023" }, signal: AbortSignal.timeout(20_000) });
      await res.body?.cancel().catch(() => undefined);
      if (res.status === 404 || res.status === 403 || res.status === 400) return 0;
      if (!res.ok && res.status !== 206) continue;
      if (!(res.headers.get("content-type") ?? "").startsWith("image/")) return 0;
      const total = Number(res.headers.get("content-range")?.split("/")[1] ?? res.headers.get("content-length") ?? NaN);
      return Number.isFinite(total) && total > 0 ? total : 1;
    } catch {
      // noch ein Versuch
    }
  }
  return 0;
}

/**
 * Manche Quellen liefern für unbekannte Karten ein Platzhalterbild statt „nicht gefunden“ (Scrydex).
 * Darum vorab die Größe des Platzhalters je Quelle messen (Adresse einer Karte, die es sicher nicht gibt);
 * ein Bild genau dieser Größe gilt als „kein Bild“.
 */
export const PLACEHOLDER_PROBES: Record<string, string> = {
  [SCRYDEX]: `${SCRYDEX}/zz-nicht-vorhanden-999/large`,
  "https://assets.tcgdex.net": "https://assets.tcgdex.net/en/zz/zz-nicht-vorhanden/999/high.webp",
  [LIMITLESS]: `${LIMITLESS}/ZZZ/ZZZ_999_R_EN_LG.png`,
  "https://images.pokemontcg.io": "https://images.pokemontcg.io/zz/999_hires.png",
};

export async function placeholderSizes(): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const [prefix, url] of Object.entries(PLACEHOLDER_PROBES)) {
    const size = await imageSize(url);
    if (size > 0) out.set(prefix, size);
  }
  return out;
}

/** Ist das ein echtes Kartenbild (kein Platzhalter)? */
export function isRealImage(url: string, size: number, placeholders: ReadonlyMap<string, number>): boolean {
  if (size <= 0) return false;
  for (const [prefix, p] of placeholders) if (url.startsWith(prefix) && size === p) return false;
  return true;
}

/** Set bei pokemontcg.io (für Scrydex): gleicher Name, sonst gleicher Erscheinungstag und gleiche Kartenzahl */
export function ptcgSetFor(set: TcgdexSet, ptcg: readonly PtcgSet[]): string | null {
  // Gleiche Kennung (TCGdex "sv03.5" = pokemontcg.io "sv3pt5", Promos wie "svp", "swshp" gleich)
  const asPtcg = set.id.replace(/\.5$/, "pt5").replace(/^([a-z]+)0(\d)/, "$1$2");
  const alias = PTCG_SET_ALIAS[set.id];
  const sameId = ptcg.find((p) => p.id === alias || p.id === set.id || p.id === asPtcg || (set.id === "hgssp" && p.id === "hsp"));
  if (sameId) return sameId.id;
  const byName = ptcg.filter((p) => simple(p.name) === simple(set.name));
  if (byName.length === 1) return byName[0].id;
  const day = set.releaseDate?.replace(/-/g, "/");
  const byDay = ptcg.filter((p) => day && p.releaseDate === day && (!set.cardCount?.total || p.total === set.cardCount.total));
  return byDay.length === 1 ? byDay[0].id : null;
}

/** Mögliche Bildadressen einer Karte, die beste zuerst */
export function imageCandidates(set: TcgdexSet, localId: string, cardId: string, lang: CatalogLang, ptcgSet: string | null, ptcgImage: string | null = null): string[] {
  // Eigene Zählung und Kürzel doppelt vergeben: nur die geprüfte Zuordnung, sonst lieber kein Bild als ein falsches
  if (set.id === "30th-c") return KLASSISCHE_SAMMLUNG[localId] ? [`${SCRYDEX}/${KLASSISCHE_SAMMLUNG[localId].bild}/large`] : [];
  const out: string[] = [];
  if (EINZELBILDER[cardId]) out.push(EINZELBILDER[cardId]);
  if (ptcgImage) out.push(ptcgImage);
  const guess = pokemontcgImage(set.id, localId);
  // Wie bisher zuerst (sonst ändert sich das Bild bereits aufgenommener Karten)
  const guessFirst = guess && (lang === "en" || set.id in POKEMONTCG_SETS);
  if (guessFirst) out.push(guess);
  const abbr = set.abbreviation?.official;
  if (abbr && /^[A-Za-z0-9]{2,8}$/.test(abbr)) {
    const no = /^\d+$/.test(localId) ? localId.padStart(3, "0") : localId;
    if (lang === "de") out.push(`${LIMITLESS}/${abbr}/${abbr}_${no}_R_DE_LG.png`);
    out.push(`${LIMITLESS}/${abbr}/${abbr}_${no}_R_EN_LG.png`);
  }
  // Scrydex: Set-Kennung von pokemontcg.io, sonst das offizielle Kürzel klein (z. B. „mcd23“) oder die TCGdex-Kennung
  const scry = /^\d+$/.test(localId) ? String(Number(localId)) : localId;
  for (const id of [ptcgSet, abbr?.toLowerCase(), set.id]) if (id && /^[\w.-]+$/.test(id) && /^[\w.-]+$/.test(scry)) out.push(`${SCRYDEX}/${id}-${scry}/large`);
  const serie = set.serie?.id;
  if (serie && /^[\w.-]+$/.test(serie) && /^[\w.-]+$/.test(set.id) && /^[\w.-]+$/.test(localId)) {
    for (const other of OTHER_LANGS[lang] ?? []) out.push(`https://assets.tcgdex.net/${other}/${serie}/${set.id}/${localId}/high.webp`);
  }
  if (guess && !guessFirst) out.push(guess);
  return [...new Set(out)];
}

export type ImageSearch = {
  cards: CatalogCard[];
  /** Karten ohne Bild bei TCGdex */
  without: number;
  /** gefunden je Quelle */
  bySource: Record<string, number>;
  /** weiterhin ohne Bild */
  missing: { id: string; name: string; set: string }[];
};

const sourceOf = (url: string) =>
  url.includes("pokemontcg.io") ? "pokemontcg.io" : url.includes("limitless") ? "Limitless" : url.includes("scrydex") ? "Scrydex" : url.includes("tcgdex") ? "TCGdex andere Sprache" : "von Hand";

/**
 * Für alle Karten ohne TCGdex-Bild eine Bildquelle suchen.
 * skip: Kennungen, die schon mit Bild im Katalog landen (z. B. dieselbe Karte in der anderen Sprache ist egal – jede Sprache zählt einzeln)
 */
export async function findImages(sets: readonly TcgdexSet[], lang: CatalogLang): Promise<ImageSearch> {
  let ptcg: PtcgSet[] = [];
  try {
    const res = await fetch(PTCG_SETS, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(30_000) });
    if (res.ok) ptcg = (await res.json()) as PtcgSet[];
  } catch {
    // ohne Scrydex weiter
  }
  const todo: { set: (typeof sets)[number]; card: NonNullable<TcgdexSet["cards"]>[number]; ptcgSet: string | null }[] = [];
  for (const set of sets) {
    const ptcgSet = ptcg.length ? ptcgSetFor(set, ptcg) : null;
    for (const card of set.cards ?? []) {
      if (!card.id || !card.localId) continue;
      if (card.image && card.image.startsWith("https://assets.tcgdex.net/")) continue;
      todo.push({ set, card, ptcgSet });
    }
  }
  const bySource: Record<string, number> = {};
  const missing: ImageSearch["missing"] = [];
  const placeholders = await placeholderSizes();
  // Kartenlisten von pokemontcg.io nur für die Sets laden, in denen Bilder fehlen
  const ptcgCards = new Map<string, PtcgCardBrief[]>();
  for (const id of new Set(todo.map((t) => t.ptcgSet).filter((x): x is string => !!x))) {
    try {
      const res = await fetch(`${PTCG_CARDS}/${id}.json`, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(30_000) });
      if (res.ok) ptcgCards.set(id, (await res.json()) as PtcgCardBrief[]);
    } catch {
      // ohne diese Liste weiter
    }
  }
  const found = await mapLimit(todo, 8, async ({ set, card, ptcgSet }) => {
    const fromList = ptcgSet && ptcgCards.has(ptcgSet) ? ptcgCardImage(ptcgCards.get(ptcgSet)!, card.name, card.localId, lang) : null;
    for (const url of imageCandidates(set, card.localId, card.id, lang, ptcgSet, fromList)) {
      if (isRealImage(url, await imageSize(url), placeholders)) return url;
    }
    return null;
  });
  const cards: CatalogCard[] = [];
  todo.forEach(({ set, card }, i) => {
    const url = found[i];
    if (!url) {
      missing.push({ id: card.id, name: card.name, set: set.name });
      return;
    }
    bySource[sourceOf(url)] = (bySource[sourceOf(url)] ?? 0) + 1;
    cards.push({
      id: catalogId("pokemon", lang, card.id),
      game: "pokemon",
      lang,
      ref: `tcgdex:${card.id}`,
      set: set.id,
      setName: set.name,
      number: cardNumber(set, card.localId),
      name: card.name,
      image: url,
    });
  });
  return { cards, without: todo.length, bySource, missing };
}
