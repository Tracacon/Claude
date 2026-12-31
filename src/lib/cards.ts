import "server-only";
import type { CardHit, CardInfo } from "@/lib/marketplace";
import { normalizeSetCode, setsForCode } from "@/lib/set-codes";
import { extraCardImage } from "@/lib/card-image-fallback";
import { isPocketSet, pokemonCardId } from "@/lib/card-catalog";
import { englishCardName } from "@/lib/pokemon-names";
import { fetchOfficialPokemonJapanCard, officialPokemonJapanSet } from "@/lib/pokemon-japan";

/**
 * Pokémon-Kartensuche über TCGdex (https://tcgdex.dev): kostenlos, ohne Zugangsschlüssel,
 * mit deutschen und englischen Kartennamen. Nur lesend.
 *
 * Gesucht wird gleichzeitig auf Deutsch und Englisch, damit "Glurak" und "Charizard" dieselbe Karte finden.
 * Die Nummer von der Karte ("199/165") grenzt die Suche ein und findet die Karte auch ganz ohne Namen.
 */

const API = process.env.TCGDEX_API_URL ?? "https://api.tcgdex.net/v2";
const TIMEOUT = 8_000;
const MAX_HITS = 30;
/** Set-Liste so lange im Speicher behalten */
const SETS_TTL = 12 * 60 * 60_000;

type Lang = "de" | "en" | "ja";
type CardBrief = { id: string; localId: string; name: string; image?: string };
type SetBrief = { id: string; name: string; cardCount?: { official?: number; total?: number } };
type SetInfo = { name: string; official: number | null; order: number };
type CardFull = CardBrief & {
  rarity?: string;
  set?: { id: string; name: string; cardCount?: { official?: number } };
};

const setsCache = new Map<Lang, { at: number; sets: Map<string, SetInfo> }>();

async function getJson<T>(path: string): Promise<T | null> {
  const res = await fetch(`${API}${path}`, {
    signal: AbortSignal.timeout(TIMEOUT),
    headers: { Accept: "application/json" },
    // Bei Cloudflare zwischenspeichern: Sets und Karten ändern sich selten, so geht jede weitere Suche schneller
    cf: { cacheTtl: 6 * 60 * 60, cacheEverything: true },
  } as RequestInit);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Kartendatenbank: Antwort ${res.status}`);
  return (await res.json()) as T;
}

/** Alle Sets mit Name, offizieller Kartenzahl und Reihenfolge (neuere Sets haben eine höhere Zahl) */
async function getSets(lang: Lang): Promise<Map<string, SetInfo>> {
  const cached = setsCache.get(lang);
  if (cached && Date.now() - cached.at < SETS_TTL) return cached.sets;
  const list = (await getJson<SetBrief[]>(`/${lang}/sets`)) ?? [];
  const sets = new Map<string, SetInfo>();
  list.forEach((s, i) => sets.set(s.id, { name: s.name, official: s.cardCount?.official ?? null, order: i }));
  setsCache.set(lang, { at: Date.now(), sets });
  return sets;
}

/** Set-Kennung aus der Karten-Kennung: "sv03.5-199" → "sv03.5" */
function setIdOf(card: CardBrief) {
  return card.id.endsWith(`-${card.localId}`) ? card.id.slice(0, -(card.localId.length + 1)) : card.id.slice(0, card.id.lastIndexOf("-"));
}

/** Nummer, wie sie auf der Karte steht: "199/165" (bei Promos ohne Gesamtzahl nur "SWSH020") */
function printedNumber(localId: string, official: number | null | undefined) {
  return /^\d+$/.test(localId) && official ? `${localId}/${official}` : localId;
}

export function cardImage(base: string | undefined, size: "low" | "high" = "low") {
  return base && base.startsWith("https://assets.tcgdex.net/") ? `${base}/${size}.webp` : null;
}

/** Zerlegt die Eingabe in Name und Kartennummer: "Glurak ex 199/165" → { name: "Glurak ex", number: "199", total: 165 } */
export function parseCardQuery(input: string) {
  let name = input.trim().replace(/\s+/g, " ").slice(0, 60);
  let number: string | null = null;
  let total: number | null = null;
  const m = name.match(/(?:^|\s)#?([A-Za-z]{0,6}\d{1,4}[a-z]?)(?:\s*\/\s*(\d{1,4}))?$/);
  if (m && /\d/.test(m[1])) {
    number = m[1];
    total = m[2] ? Number(m[2]) : null;
    name = name.slice(0, m.index).trim();
  }
  return { name, number, total };
}

/**
 * Schreibweisen einer Nummer in der Datenbank: "5" kann als "5", "05" oder "005" geführt sein.
 * Achtung: TCGdex findet mit "eq:" bei nur einem einzigen Wert nichts, deshalb immer mehrere Werte.
 */
export function numberVariants(n: string) {
  // Mit Buchstaben (z. B. "SWSH020"): Groß- und Kleinschreibung ergeben immer mindestens zwei Werte
  if (!/^\d+$/.test(n)) return [...new Set([n, n.toUpperCase(), n.toLowerCase()])];
  const plain = String(Number(n));
  return [...new Set([plain, plain.padStart(2, "0"), plain.padStart(3, "0"), plain.padStart(4, "0"), `0${plain}`, n])];
}

function filterQuery(name: string, number: string | null) {
  const q = new URLSearchParams();
  if (name) q.set("name", name);
  if (number) q.set("localId", `eq:${numberVariants(number).join("|")}`);
  return q.toString();
}

/** Kartensuche für die Vorschläge beim Tippen */
export async function searchCards(input: string): Promise<CardHit[]> {
  const { name, number, total } = parseCardQuery(input);
  // Ohne Namen nur mit vollständiger Nummer ("199/165"), sonst gäbe es zu viele Treffer
  if (name.length < 2 && !(number && total)) return [];

  const query = filterQuery(name, number);
  const [de, en, setsDe, setsEn] = await Promise.all([
    getJson<CardBrief[]>(`/de/cards?${query}`).catch(() => null),
    getJson<CardBrief[]>(`/en/cards?${query}`).catch(() => null),
    getSets("de").catch(() => new Map<string, SetInfo>()),
    getSets("en").catch(() => new Map<string, SetInfo>()),
  ]);
  if (!de && !en) throw new Error("Kartendatenbank nicht erreichbar");

  const enById = new Map((en ?? []).map((c) => [c.id, c]));
  const merged = new Map<string, { de?: CardBrief; en?: CardBrief }>();
  for (const c of de ?? []) merged.set(c.id, { de: c, en: enById.get(c.id) });
  for (const c of en ?? []) if (!merged.has(c.id)) merged.set(c.id, { en: c });

  const hits: (CardHit & { order: number; setId: string; deMissing: boolean })[] = [];
  for (const [id, { de: d, en: e }] of merged) {
    const card = (d ?? e)!;
    const setId = setIdOf(card);
    if (isPocketSet(setId)) continue;
    const set = setsDe.get(setId) ?? setsEn.get(setId);
    if (total && set?.official && set.official !== total) continue;
    hits.push({
      id,
      name: card.name,
      name_en: e && d && e.name !== d.name ? e.name : null,
      set: set?.name ?? setId,
      number: printedNumber(card.localId, set?.official),
      image: cardImage(d?.image ?? e?.image) ?? extraCardImage(id),
      order: setsEn.get(setId)?.order ?? set?.order ?? -1,
      setId,
      deMissing: !d,
    });
  }
  // Neueste Sets zuerst
  hits.sort((a, b) => b.order - a.order);
  const top = hits.slice(0, MAX_HITS);

  // Wer auf Englisch sucht ("Charizard"), findet die Karte nur in der englischen Liste.
  // Den deutschen Namen holen wir dann aus dem deutschen Set (zwischengespeichert, höchstens 10 Sets).
  const missingSets = [...new Set(top.filter((h) => h.deMissing).map((h) => h.setId))].slice(0, 10);
  const deSets = new Map(
    await Promise.all(missingSets.map(async (id) => [id, await getSetFull("de", id).catch(() => null)] as const)),
  );
  return top.map(({ order: _order, setId, deMissing, ...h }) => {
    void _order;
    if (!deMissing) return h;
    const deCard = deSets.get(setId)?.cards?.find((c) => c.id === h.id);
    if (!deCard || deCard.name === h.name) return h;
    return { ...h, name: deCard.name, name_en: h.name, image: cardImage(deCard.image) ?? h.image };
  });
}

/** Sets aus dem Handyspiel "TCG Pocket" (A1, A1a, B1, P-A …) gibt es nicht als echte Karten */
export { isPocketSet };

/** Nummer vergleichbar machen: "199/165" → "199", "005" → "5", "tg05" → "TG5" */
export function normalizeCardNumber(input: string) {
  return input
    .trim()
    .toUpperCase()
    .split("/")[0]
    .replace(/\s+/g, "")
    .replace(/^([A-Z-]*)0*(\d)/, "$1$2");
}

type SetFull = SetBrief & { cards?: CardBrief[] };
const setDetailCache = new Map<string, { at: number; set: SetFull | null }>();

async function getSetFull(lang: Lang, id: string): Promise<SetFull | null> {
  const key = `${lang}:${id}`;
  const cached = setDetailCache.get(key);
  if (cached && Date.now() - cached.at < SETS_TTL) return cached.set;
  const set = await getJson<SetFull>(`/${lang}/sets/${encodeURIComponent(id)}`);
  setDetailCache.set(key, { at: Date.now(), set });
  return set;
}

export type CodeSearchResult = { sets: { code: string; name: string }[]; hits: CardHit[] };

/**
 * Karte über Set-Kürzel und Nummer finden, z. B. "MEW" + "199" oder japanisch "SV4a" + "205".
 * selectedId: schon gewählte Karte (z. B. aus dem Scan). Die deutsche und englische Liste kennt keine japanischen
 * Karten, sie wird deshalb direkt nachgesehen und kommt dazu, wenn Kürzel und Nummer zu ihr passen.
 */
export async function searchByCode(codeInput: string, numberInput: string, selectedId?: string | null): Promise<CodeSearchResult> {
  const found = await searchPrinted(codeInput, numberInput);
  const id = selectedId?.trim().replace(/^tcgdex:/, "");
  if (id && !found.hits.some((h) => h.id === id)) {
    const card = await japaneseById(id, codeInput, numberInput);
    if (card) return { sets: found.sets.length > 0 ? found.sets : [{ code: normalizeSetCode(codeInput), name: card.set }], hits: [card, ...found.hits] };
  }
  if (found.hits.length > 0) return found;
  const hits = (await searchJapanese(codeInput, numberInput).catch(() => [])).map((h) => ({ ...h, name_en: h.name_en ?? englishCardName(h.name) }));
  return hits.length > 0 ? { sets: [{ code: normalizeSetCode(codeInput), name: hits[0].set }], hits } : found;
}

/** Japanische Karte über ihre Kennung, nur wenn Kürzel und Nummer dazu passen */
async function japaneseById(id: string, code: string, number: string): Promise<CardHit | null> {
  const official = /^jp-\d+$/.test(id) ? await fetchOfficialPokemonJapanCard(id) : null;
  if (!official || normalizeSetCode(official.set) !== normalizeSetCode(code) || normalizeCardNumber(official.number) !== normalizeCardNumber(number)) return null;
  return { id, name: official.name, name_en: englishCardName(official.name), set: official.setName, number: official.number, image: official.image };
}

/** Deutsche und englische Sets. Bekannte Kürzel stehen in set-codes.json; unbekannte (neue Sets) fragt der Server bei TCGdex nach. */
export async function searchPrinted(codeInput: string, numberInput: string): Promise<CodeSearchResult> {
  const code = normalizeSetCode(codeInput).slice(0, 12);
  if (!/^[A-Z0-9:-]{1,12}$/.test(code)) return { sets: [], hits: [] };

  let setIds = setsForCode(code).map((s) => s.id);
  if (setIds.length === 0) {
    // Achtung: TCGdex findet mit "eq:" bei nur einem einzigen Wert nichts, deshalb zwei Schreibweisen
    const found = await getJson<SetBrief[]>(`/en/sets?${new URLSearchParams({ "abbreviation.official": `eq:${code}|${code.toLowerCase()}` })}`);
    setIds = (found ?? []).map((s) => s.id).filter((id) => !isPocketSet(id)).slice(0, 3);
  }
  if (setIds.length === 0) return { sets: [], hits: [] };

  const wanted = normalizeCardNumber(numberInput);
  const results = await Promise.all(
    setIds.map(async (id) => {
      const [de, en] = await Promise.all([getSetFull("de", id).catch(() => null), getSetFull("en", id).catch(() => null)]);
      return { de, en };
    }),
  );

  const sets: CodeSearchResult["sets"] = [];
  const hits: CardHit[] = [];
  for (const { de, en } of results) {
    const set = de ?? en;
    if (!set) continue;
    sets.push({ code, name: set.name });
    if (!wanted) continue;
    const official = set.cardCount?.official ?? en?.cardCount?.official ?? null;
    const enById = new Map((en?.cards ?? []).map((c) => [c.id, c]));
    const pool = new Map<string, { de?: CardBrief; en?: CardBrief }>();
    for (const c of de?.cards ?? []) pool.set(c.id, { de: c, en: enById.get(c.id) });
    for (const c of en?.cards ?? []) if (!pool.has(c.id)) pool.set(c.id, { en: c });
    for (const [cardId, { de: d, en: e }] of pool) {
      const card = (d ?? e)!;
      if (normalizeCardNumber(card.localId) !== wanted) continue;
      hits.push({
        id: cardId,
        name: card.name,
        name_en: e && d && e.name !== d.name ? e.name : null,
        set: set.name,
        number: printedNumber(card.localId, official),
        image: cardImage(d?.image ?? e?.image) ?? extraCardImage(cardId),
      });
    }
  }
  return { sets, hits };
}

/**
 * Japanische Karte über das gedruckte Set-Kürzel ("SV4a", "S12a") und die Nummer finden.
 * Japanische Sets haben eigene Kürzel und Nummern; TCGdex führt sie in einer eigenen Liste.
 */
export async function searchJapanese(codeInput: string, numberInput: string): Promise<CardHit[]> {
  const code = codeInput.trim().toLowerCase();
  const wanted = normalizeCardNumber(numberInput);
  if (!/^[a-z0-9-]{1,12}$/.test(code) || !wanted) return [];
  const officialHits = officialPokemonJapanSet(code)
    .filter((card) => normalizeCardNumber(card.number) === wanted)
    .map((card): CardHit => ({
      id: pokemonCardId(card.ref)!,
      name: card.name,
      name_en: null,
      set: card.setName,
      number: card.number,
      image: card.image,
    }));
  if (officialHits.length > 0) return officialHits;
  const sets = await getSets("ja");
  const ids = [...sets.keys()].filter((id) => id.toLowerCase() === code);
  const hits: CardHit[] = [];
  for (const id of ids) {
    const set = await getSetFull("ja", id).catch(() => null);
    const official = set?.cardCount?.official ?? sets.get(id)?.official ?? null;
    for (const c of set?.cards ?? []) {
      if (normalizeCardNumber(c.localId) !== wanted) continue;
      hits.push({ id: c.id, name: c.name, name_en: null, set: set!.name, number: printedNumber(c.localId, official), image: cardImage(c.image) });
    }
  }
  return hits;
}

export const CARD_ID_PATTERN = /^[A-Za-z0-9._-]{1,60}$/;

/** Daten einer Karte zum Speichern im Inserat. Liest direkt aus der Kartendatenbank, nicht aus dem Formular. */
/** Bild einer Karte in einer bestimmten Sprache (für Treffer der Bilderkennung, die je Sprache getrennt sind) */
export async function getCardImageIn(lang: Lang, id: string): Promise<string | null> {
  if (!CARD_ID_PATTERN.test(id)) return null;
  if (/^jp-\d+$/.test(id)) return (await fetchOfficialPokemonJapanCard(id))?.image ?? null;
  const card = await getJson<CardBrief>(`/${lang}/cards/${encodeURIComponent(id)}`).catch(() => null);
  if (cardImage(card?.image) || lang === "ja") return cardImage(card?.image);
  // Kein Bild in dieser Sprache: dieselbe Karte in der anderen Sprache, sonst aus einer anderen Quelle
  const other = await getJson<CardBrief>(`/${lang === "de" ? "en" : "de"}/cards/${encodeURIComponent(id)}`).catch(() => null);
  return cardImage(other?.image) ?? extraCardImage(id);
}

export async function getCardInfo(id: string): Promise<CardInfo | null> {
  if (!CARD_ID_PATTERN.test(id)) return null;
  const official = /^jp-\d+$/.test(id) ? await fetchOfficialPokemonJapanCard(id) : null;
  if (official) return {
    card_ref: official.ref,
    card_name: official.name,
    card_name_en: englishCardName(official.name),
    card_set: official.setName,
    card_number: official.number,
    card_rarity: null,
    card_image: official.image,
  };
  const path = `/cards/${encodeURIComponent(id)}`;
  const [de, en] = await Promise.all([
    getJson<CardFull>(`/de${path}`).catch(() => null),
    getJson<CardFull>(`/en${path}`).catch(() => null),
  ]);
  // Japanische Karten (eigene Sets wie "SV4a") gibt es nur in der japanischen Liste
  const card = de ?? en ?? (await getJson<CardFull>(`/ja${path}`).catch(() => null));
  if (!card || !card.set) return null;
  return {
    card_ref: `tcgdex:${card.id}`,
    card_name: card.name.slice(0, 100),
    card_name_en: en && en.name !== card.name ? en.name.slice(0, 100) : null,
    card_set: card.set.name.slice(0, 100),
    card_number: printedNumber(card.localId, card.set.cardCount?.official).slice(0, 20),
    card_rarity: card.rarity && card.rarity !== "None" ? card.rarity.slice(0, 60) : null,
    // Viele deutsche Karten haben bei TCGdex kein eigenes Bild: dann das englische, sonst eine andere Quelle
    card_image: cardImage(de?.image) ?? cardImage(en?.image) ?? cardImage(card.image) ?? extraCardImage(card.id),
  };
}
