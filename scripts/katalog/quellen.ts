/**
 * Quellen für den Kartenkatalog: offene Kartendatenbanken mit Bildern.
 * - Pokémon: TCGdex (https://tcgdex.dev), kostenlos, ohne Zugangsschlüssel, mehrere Sprachen
 * - One Piece: OPTCG API (https://optcgapi.com), kostenlos, nur englische Karten
 *
 * Beide werden von Freiwilligen betrieben: wenige Anfragen gleichzeitig, kurze Pausen, Wiederholung bei Fehlern.
 */
import { catalogId, isPocketSet, type CatalogCard, type CatalogLang } from "../../src/lib/card-catalog.ts";

export const USER_AGENT = "Tracacon-Kartenkatalog (+https://github.com/Tracacon/Claude)";
const TCGDEX = process.env.TCGDEX_API_URL ?? "https://api.tcgdex.net/v2";
const OPTCG = process.env.OPTCG_API_URL ?? "https://optcgapi.com/api";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Abrufen mit Zeitlimit und bis zu 3 Wiederholungen (bei Netzfehlern und Serverfehlern) */
export async function fetchWithRetry(url: string, tries = 4): Promise<Response> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(30_000) });
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) return res;
      last = new Error(`${url}: Antwort ${res.status}`);
    } catch (e) {
      last = e;
    }
    await sleep(1000 * 2 ** i);
  }
  throw last instanceof Error ? last : new Error(String(last));
}

async function getJson<T>(url: string): Promise<T | null> {
  const res = await fetchWithRetry(url);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${url}: Antwort ${res.status}`);
  return (await res.json()) as T;
}

/** Aufgaben mit höchstens `limit` gleichzeitig abarbeiten */
export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

// --- Pokémon (TCGdex) ---------------------------------------------------------------

export type TcgdexSetBrief = { id: string; name: string };
export type TcgdexSet = {
  id: string;
  name: string;
  /** Offizielles Set-Kürzel, z. B. "MEP" (für Bilder von Limitless TCG) */
  abbreviation?: { official?: string };
  releaseDate?: string;
  /** Serie, z. B. { id: "sv" } (Teil der Bildadresse bei TCGdex) */
  serie?: { id?: string };
  cardCount?: { official?: number; total?: number };
  cards?: { id: string; localId: string; name: string; image?: string }[];
};

/** Nummer, wie sie auf der Karte steht: "199/165" (Promos ohne Gesamtzahl: "SWSH020") */
export function printedNumber(localId: string, official: number | null | undefined) {
  return /^\d+$/.test(localId) && official ? `${localId}/${official}` : localId;
}

/**
 * „30 Jahre: Klassische Sammlung“ (TCGdex 30th-c, 16.9.2026): 30 Nachdrucke alter Karten. TCGdex zählt sie von 001 bis 030,
 * auf den Karten steht aber die Nummer des Originals, und so führt sie auch die Bildquelle (Scrydex, Set me55c).
 * Das Kürzel „30C“ teilt sich das Set mit der Hauptserie 30th; darüber gesuchte Bilder zeigen fremde Karten.
 * Deshalb hier von Hand zugeordnet (Bilder und Nummern am 31.12.2026 einzeln angesehen).
 */
export const KLASSISCHE_SAMMLUNG: Record<string, { bild: string; nummer: string }> = {
  "001": { bild: "me55c-4", nummer: "4/102" }, // Charizard
  "002": { bild: "me55c-5", nummer: "5/109" }, // Delcatty
  "003": { bild: "me55c-11", nummer: "11/113" }, // Metagross
  "004": { bild: "me55c-11g", nummer: "11/101" }, // Genesect EX
  "005": { bild: "me55c-18", nummer: "18/132" }, // Misty
  "006": { bild: "me55c-19", nummer: "19/109" }, // Dark Tyranitar
  "007": { bild: "me55c-25", nummer: "25/111" }, // Sneasel
  "008": { bild: "me55c-33", nummer: "33/181" }, // Pikachu & Zekrom GX
  "009": { bild: "me55c-41", nummer: "41/122" }, // Greninja BREAK
  "010": { bild: "me55c-43", nummer: "43/146" }, // Uxie
  "011": { bild: "me55c-47", nummer: "47/127" }, // Crobat G
  "012": { bild: "me55c-50", nummer: "50/185" }, // Raikou
  "013": { bild: "me55c-57", nummer: "57/111" }, // Buzzwole GX
  "014": { bild: "me55c-58", nummer: "58/102" }, // Pikachu
  "015": { bild: "me55c-69", nummer: "69/132" }, // Erika's Jigglypuff
  "016": { bild: "me55c-85", nummer: "85/124" }, // Rayquaza EX
  "017": { bild: "me55c-89", nummer: "89/149" }, // Solgaleo GX
  "018": { bild: "me55c-94", nummer: "94/102" }, // Gengar
  "019": { bild: "me55c-99", nummer: "99/102" }, // Darkrai & Cresselia LEGEND (oben)
  "020": { bild: "me55c-100", nummer: "100/102" }, // Darkrai & Cresselia LEGEND (unten)
  "021": { bild: "me55c-101", nummer: "101/101" }, // N
  "022": { bild: "me55c-106p", nummer: "106/106" }, // Palkia LV.X
  "023": { bild: "me55c-106m", nummer: "106/160" }, // M Gardevoir EX
  "024": { bild: "me55c-106", nummer: "106/105" }, // Shining Celebi
  "025": { bild: "me55c-108", nummer: "108/115" }, // Scizor ex
  "026": { bild: "me55c-114", nummer: "114/264" }, // Mew VMAX
  "027": { bild: "me55c-123", nummer: "123/172" }, // Arceus VSTAR
  "028": { bild: "me55c-138", nummer: "138/202" }, // Zacian V
  "029": { bild: "me55c-149", nummer: "149/147" }, // Lugia
  "030": { bild: "me55c-203", nummer: "203/193" }, // Magikarp
};

/** Nummer, wie sie auf der Karte steht. Der Scanner gleicht sie mit der gelesenen Nummer ab (card-number-match.ts). */
export function cardNumber(set: { id: string; cardCount?: { official?: number } }, localId: string) {
  return (set.id === "30th-c" ? KLASSISCHE_SAMMLUNG[localId]?.nummer : undefined) ?? printedNumber(localId, set.cardCount?.official);
}

/**
 * Ersatzbild für englische Karten, die bei TCGdex kein Bild haben (vor allem alte Promos):
 * pokemontcg.io benutzt für diese Sets dieselben Kürzel ("basep", "dpp", "np") und Nummern.
 * Gibt es das Bild dort nicht, schlägt das Laden fehl und die Karte bleibt draußen.
 */
export function pokemontcgImage(setId: string, localId: string): string | null {
  const set = POKEMONTCG_SETS[setId] ?? (/^[a-z]{2,8}\d{0,2}$/.test(setId) ? setId : null);
  if (!set || !/^[A-Za-z]{0,6}\d{1,4}[a-z]?$/.test(localId)) return null;
  return `https://images.pokemontcg.io/${set}/${localId}_hires.png`;
}

/**
 * Teil-Sets aus Schwert & Schild, die bei TCGdex kein Bild haben (Trainer-Galerie, Galar-Galerie,
 * Glänzendes Schicksal, Celebrations Classic Collection). Kürzel bei pokemontcg.io.
 * Diese Karten gibt es sonst in keiner Sprache im Katalog, deshalb auch für deutsche Einträge.
 */
export const POKEMONTCG_SETS: Record<string, string> = {
  swsh9tg: "swsh9tg",
  swsh10tg: "swsh10tg",
  swsh11tg: "swsh11tg",
  swsh12tg: "swsh12tg",
  "swsh12.5gg": "swsh12pt5gg",
  "swsh4.5sv": "swsh45sv",
  cel25cc: "cel25c",
};

/**
 * Karten eines TCGdex-Sets mit TCGdex-Bild in Katalogkarten umwandeln.
 * Karten ohne Bild sucht bildsuche.ts in anderen Quellen (pokemontcg.io, Limitless, Scrydex).
 */
export function tcgdexCards(set: TcgdexSet, lang: CatalogLang): CatalogCard[] {
  const out: CatalogCard[] = [];
  for (const c of set.cards ?? []) {
    if (!c.id || !c.localId) continue;
    if (!c.image || !c.image.startsWith("https://assets.tcgdex.net/")) continue;
    out.push({
      id: catalogId("pokemon", lang, c.id),
      game: "pokemon",
      lang,
      ref: `tcgdex:${c.id}`,
      set: set.id,
      setName: set.name,
      number: cardNumber(set, c.localId),
      name: c.name,
      // Größeres Bild (600 × 825 Pixel): Details helfen beim Unterscheiden ähnlicher Karten
      image: `${c.image}/high.webp`,
    });
  }
  return out;
}

/** Alle Sets einer Sprache mit ihren Karten (auch Karten ohne Bild) */
export async function tcgdexSets(lang: CatalogLang): Promise<TcgdexSet[]> {
  // Ohne Pokémon TCG Pocket (nur im Handyspiel, keine echten Karten)
  const sets = ((await getJson<TcgdexSetBrief[]>(`${TCGDEX}/${lang}/sets`)) ?? []).filter((s) => !isPocketSet(s.id));
  const details = await mapLimit(sets, 3, (s) => getJson<TcgdexSet>(`${TCGDEX}/${lang}/sets/${encodeURIComponent(s.id)}`));
  return details.filter((d): d is TcgdexSet => !!d);
}

export async function pokemonCards(lang: CatalogLang, sets?: TcgdexSet[]): Promise<CatalogCard[]> {
  return (sets ?? (await tcgdexSets(lang))).flatMap((d) => tcgdexCards(d, lang));
}

/**
 * Nummern japanischer Karten aus TCGdex: Set-Kürzel + Name → Nummer, nur wenn der Name im Set genau einmal vorkommt.
 * TCGdex kennt viele japanische Karten auch ohne Bild; so muss nicht jede offizielle Detailseite geladen werden.
 */
export function japanNumbersByName(sets: readonly TcgdexSet[]): Map<string, string> {
  const found = new Map<string, string | null>();
  for (const set of sets) {
    for (const c of set.cards ?? []) {
      if (!c.localId || !c.name) continue;
      const key = `${set.id.toLowerCase()}|${c.name.normalize("NFKC")}`;
      found.set(key, found.has(key) ? null : printedNumber(c.localId, set.cardCount?.official));
    }
  }
  return new Map([...found].filter((e): e is [string, string] => e[1] !== null));
}

// --- One Piece (OPTCG API) ----------------------------------------------------------

export type OptcgCard = {
  card_name?: string;
  card_set_id?: string;
  card_image_id?: string;
  card_image?: string;
  set_id?: string;
  set_name?: string;
};

/** One-Piece-Karten umwandeln. Parallel-Karten (gleiche Nummer, anderes Bild) bleiben einzeln erhalten. */
export function optcgCards(items: readonly OptcgCard[]): CatalogCard[] {
  const seen = new Set<string>();
  const out: CatalogCard[] = [];
  for (const c of items) {
    const imageId = c.card_image_id?.trim();
    if (!imageId || !c.card_set_id || !c.card_image?.startsWith("https://optcgapi.com/") || seen.has(imageId)) continue;
    if (!/^[A-Za-z0-9_-]+$/.test(imageId)) continue;
    seen.add(imageId);
    out.push({
      id: catalogId("onepiece", "en", imageId),
      game: "onepiece",
      lang: "en",
      ref: `optcg:${imageId}`,
      set: c.set_id ?? "",
      setName: c.set_name ?? "",
      number: c.card_set_id,
      // Gleichnamige Karten tragen in der Quelle eine Nummer in Klammern: "Monkey.D.Luffy (024)"
      name: (c.card_name ?? "").replace(/\s*\(\d+\)\s*$/, "").trim(),
      image: c.card_image,
    });
  }
  return out;
}

/** Alle One-Piece-Karten; complete = alle Listen geladen (nur dann dürfen fehlende Karten entfernt werden) */
export async function onePieceCards(): Promise<{ cards: CatalogCard[]; complete: boolean }> {
  const lists = await Promise.all(
    ["allSetCards", "allSTCards", "allPromoCards"].map((p) =>
      getJson<OptcgCard[]>(`${OPTCG}/${p}/`).catch((e) => {
        console.warn(`One Piece: ${p} nicht abrufbar (${e instanceof Error ? e.message : e})`);
        return null;
      }),
    ),
  );
  return { cards: optcgCards(lists.flatMap((l) => (Array.isArray(l) ? l : []))), complete: lists.every(Array.isArray) };
}
