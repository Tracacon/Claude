"use server";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getMyProfile, canUseScanner, usesScanCredit } from "@/lib/auth";
import { matchReading, parseReading, readAndMatch, askAboutImage, DEFAULT_SCAN_MODEL, type AiBinding, type ScanMatch } from "@/lib/card-scan";
import { agree, filterByName, recognizeBest, recognizeEach, toOnePieceMatch, toScanMatch, validGray, type CatalogIndex, type RecognizeResult } from "@/lib/card-recognize";
import { onePieceWins } from "@/lib/card-game-pick";
import { STRONG_FINE } from "@/lib/card-name-match";
import { numberIsShared, pickByNumber } from "@/lib/card-number-match";
import { searchByCode, searchCards, type CodeSearchResult } from "@/lib/cards";
import { claimMesseScan, messeScanActive } from "@/lib/messe-scan";
import { claimGuestScan, isScanGuest } from "@/lib/guest-scan";
import { hitsForCert, LABEL_PROMPT, applyLabel, parseLabel, type Slab } from "@/lib/slab";
import { psaSlab } from "@/lib/psa-cert";
import { getCardPrices } from "@/lib/card-prices";
import type { CardPrices } from "@/lib/card-prices-shared";
import { mapDbError } from "@/lib/db-errors";
import type { CardHit } from "@/lib/marketplace";
import { registerLearningPhoto, uploadLearningPhoto } from "@/lib/scan-learning-store";
import { createClient } from "@/lib/supabase/server";

export type CardSearchResult = { hits: CardHit[] } | { error: "card_search_failed" | "not_authenticated" };

/** Vorschläge für die Kartensuche im Inserat-Formular (nur für angemeldete Mitglieder) */
export async function findCards(query: string): Promise<CardSearchResult> {
  const profile = await getMyProfile();
  if (!profile?.nickname) return { error: "not_authenticated" };
  const q = String(query ?? "").slice(0, 80);
  try {
    return { hits: await searchCards(q) };
  } catch (e) {
    console.error("Kartensuche", e instanceof Error ? e.message : e);
    return { error: "card_search_failed" };
  }
}

export type CodeSearchActionResult = CodeSearchResult | { error: "card_search_failed" | "not_authenticated" };

/** Karte über Set-Kürzel und Nummer (z. B. "MEW" + "199") */
export async function findCardByCode(code: string, number: string): Promise<CodeSearchActionResult> {
  const profile = await getMyProfile();
  if (!profile?.nickname) return { error: "not_authenticated" };
  try {
    return await searchByCode(String(code ?? "").slice(0, 20), String(number ?? "").slice(0, 20));
  } catch (e) {
    console.error("Kartensuche (Kürzel)", e instanceof Error ? e.message : e);
    return { error: "card_search_failed" };
  }
}

export type ScanError =
  | "not_authenticated"
  | "scan_image_invalid"
  | "scan_limit_reached"
  | "scan_busy"
  | "scan_credit_empty"
  | "guest_scan_empty"
  | "guest_scan_busy"
  | "messe_scan_busy"
  | "messe_scan_wait"
  | "messe_scan_closed"
  | "messe_scan_full"
  | "messe_scan_guest_empty"
  | "scan_unavailable"
  | "scan_unreadable"
  | "scan_failed";
/** Dauer der Schritte auf dem Server in ms (für die Tempo-Messung im Scan-Modus) */
export type ScanTiming = {
  /** Scan zählen (Datenbank) */
  claim: number;
  /** Bildvergleich (Fingerabdruck, Katalog, Feinvergleich); null = nicht gelaufen */
  image: number | null;
  /** Gewartet auf die KI-Lesung; null = nicht gebraucht */
  reading: number | null;
  /** Kartendaten und Bilder nachladen */
  info: number;
  /** Gesamt auf dem Server */
  total: number;
};
/** left: freie Scans (Mitglieder: Scan-Guthaben, Team/Admin: heute noch frei bis zur Tagesgrenze) */
/** alt: Der zweite Ausschnitt (Binder-Seite, Kartenumriss) passte besser und wurde verwendet */
/** slab: Angaben vom Etikett einer bewerteten Karte (nur Preis-Check) */
/** learn: Kennung des gespeicherten Fotos (nur mit Zustimmung, siehe scan-learning-store.ts), beim Speichern mitschicken */
export type ScanActionResult = ({ match: ScanMatch } | { error: ScanError }) & { left: number | null; timing?: ScanTiming; learn?: string; alt?: boolean; slab?: Slab };

const SCAN_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_SCAN_BYTES = 2_200_000;
/** Nahaufnahme des unteren Kartenrands (Kürzel und Nummer), freiwillig */
const MAX_DETAIL_BYTES = 1_200_000;

const validScanBlob = (b: unknown, max: number): b is Blob =>
  b instanceof Blob && SCAN_TYPES.has(b.type) && b.size > 0 && b.size <= max;

function aiBinding(): AiBinding | null {
  try {
    const env = getCloudflareContext().env as unknown as { AI?: AiBinding };
    return env.AI ?? null;
  } catch {
    return null; // lokal ohne Cloudflare
  }
}

/** Kartenkatalog für die Bilderkennung ("KARTEN" in wrangler.jsonc); fehlt lokal und in Tests */
function catalogIndex(): CatalogIndex | null {
  try {
    const env = getCloudflareContext().env as unknown as { KARTEN?: CatalogIndex };
    return env.KARTEN ?? null;
  } catch {
    return null;
  }
}

/** Graustufenbild vom Handy für den Feinvergleich (Felder gray, gw, gh); fehlt es, nur KI-Lesung */
async function grayFrom(formData: FormData, prefix: "" | "alt" = "") {
  const blob = formData.get(`${prefix}gray`);
  if (!(blob instanceof Blob) || blob.size === 0 || blob.size > 480 * 480) return null;
  return validGray(new Uint8Array(await blob.arrayBuffer()), Number(formData.get(`${prefix}gw`)), Number(formData.get(`${prefix}gh`)));
}

/** Angaben vom Etikett in der Form einer KI-Lesung der Karte */
const slabReading = (s: Slab) => ({ name: s.name, name_en: s.name, language: s.language as ScanMatch["reading"]["language"], number: s.number });

/** Mindestwert im Feinvergleich, damit ein unsicherer Bildvergleich-Treffer gezeigt wird, wenn die KI nichts liest */
const SHOW_FINE = 0.4;

/**
 * Wie viele Scans habe ich noch? Mitglieder: Scan-Guthaben (bucht fällige Belohnungen nach).
 * Team und Admins: heute noch frei bis zur Tagesgrenze.
 */
export async function getScansLeft(): Promise<number | null> {
  const profile = await getMyProfile();
  if (!profile?.nickname) return null;
  const supabase = await createClient();
  if (usesScanCredit(profile)) {
    const { data, error } = await supabase.rpc("my_scan_credit");
    return error ? null : ((data as { balance: number | null }).balance ?? null);
  }
  const { data, error } = await supabase.rpc("my_card_scans_left");
  return error ? null : (data as number);
}

/**
 * KI-Kartenscanner: Foto einer Karte lesen und in der Kartendatenbank suchen.
 * Das Foto wird nur gespeichert, wenn das Mitglied zugestimmt hat (Feld learn=1) und der Bildvergleich unsicher war
 * (Lernen aus Nutzerfotos, Migration 20261211190000). Jeder Scan zählt für die Tagesgrenze (Migration 20261206140000).
 */
export async function scanCard(formData: FormData): Promise<ScanActionResult> {
  const profile = await getMyProfile();
  // Ohne Konto: nur Preis-Check, mit Gratis-Scans (claimGuestScan prüft Verfügbarkeit und Grenzen)
  const messe = formData.get("messe") === "1" && formData.get("modus") === "preis";
  const guest = !messe && !profile && formData.get("modus") === "preis";
  if (!messe && !profile?.nickname && !guest) return { error: "not_authenticated", left: null };
  // Für alle Mitglieder (Mitglieder zahlen mit Scan-Guthaben); bei Notschalter nur Team und Admins
  if (!messe && !guest && !canUseScanner(profile)) return { error: "scan_unavailable", left: null };

  const photoEntry = formData.get("photo");
  if (!validScanBlob(photoEntry, MAX_SCAN_BYTES)) return { error: "scan_image_invalid", left: null };
  let photo: Blob = photoEntry;
  // Nahaufnahme ist nur eine Hilfe: passt sie nicht, wird ohne sie gelesen
  const detailEntry = formData.get("detail");
  let detail = validScanBlob(detailEntry, MAX_DETAIL_BYTES) ? detailEntry : null;

  const ai = aiBinding();
  // Nur für die Oberflächentests: feste Antwort statt KI (nie in Cloudflare eingetragen)
  const testReading = !ai ? process.env.CARD_SCAN_TEST_READING : undefined;
  if (!ai && !testReading) return { error: "scan_unavailable", left: null };

  const started = Date.now();
  const since = (t: number) => Date.now() - t;
  const timing: ScanTiming = { claim: 0, image: null, reading: null, info: 0, total: 0 };
  const messeClaim = messe ? await claimMesseScan() : null;
  if (messeClaim && !messeClaim.ok) return { error: messeClaim.error, left: messeClaim.error === "messe_scan_guest_empty" ? 0 : null };
  const guestClaim = guest ? await claimGuestScan() : null;
  if (guestClaim && "error" in guestClaim) return { error: guestClaim.error, left: guestClaim.error === "guest_scan_empty" ? 0 : null };
  const supabase = await createClient();
  // Scan zählen. Gleichzeitig läuft schon der Bildvergleich (günstig, nur Fingerabdruck und Katalogsuche);
  // die teure KI-Lesung startet nur, wenn der Scan gezählt ist und der Bildvergleich unsicher war.
  // Mitglieder zahlen danach 1 Scan vom Guthaben (Team und Admins nicht). Erst nach der Tagesgrenze abbuchen,
  // damit niemand Guthaben verliert, wenn die Tagesgrenze greift.
  const credit = !messe && !!profile && usesScanCredit(profile);
  const claimTask = (messeClaim ? Promise.resolve({ data: messeClaim.left, error: null }) : guestClaim
    ? Promise.resolve({ data: guestClaim.left as unknown, error: null })
    : supabase.rpc("claim_card_scan").then(async (r) => (r.error || !credit ? r : await supabase.rpc("use_scan_credit"))))
    .then((r) => {
      timing.claim = since(started);
      return r;
    });

  let base64 = Buffer.from(await photo.arrayBuffer()).toString("base64");
  // 1. Eigene Erkennung per Bildvergleich (schnell). Ist sie sicher, ist die Karte gefunden.
  const index = ai ? catalogIndex() : null;
  const gray = index ? await grayFrom(formData) : null;
  // Preis-Check: zusätzlich One Piece suchen (gleicher Fingerabdruck, eigene Katalogsuche; Pokémon bleibt wie bisher)
  const priceMode = formData.get("modus") === "preis";
  // Binder-Seite: zweiter Ausschnitt am gefundenen Kartenumriss (Felder alt, altdetail, altgray); der passendere gewinnt
  const altEntry = priceMode ? null : formData.get("alt");
  const altGray = gray && validScanBlob(altEntry, MAX_SCAN_BYTES) ? await grayFrom(formData, "alt") : null;
  const alt = altGray && validScanBlob(altEntry, MAX_SCAN_BYTES) ? { blob: altEntry, gray: altGray, base64: Buffer.from(await altEntry.arrayBuffer()).toString("base64") } : null;
  let usedAlt = false;
  const search = async (env: Parameters<typeof recognizeEach>[0], main: NonNullable<typeof gray>): Promise<RecognizeResult[]> => {
    const shot = { base64, mime: photo.type };
    if (!alt) return recognizeEach(env, shot, main, priceMode ? ["pokemon", "onepiece"] : ["pokemon"]);
    const best = await recognizeBest(env, [{ photo: shot, gray: main }, { photo: { base64: alt.base64, mime: alt.blob.type }, gray: alt.gray }], "pokemon");
    usedAlt = best.used === 1;
    return [best.result];
  };
  const side: { onepiece: RecognizeResult | null } = { onepiece: null };
  const recognizeTask: Promise<RecognizeResult | null> =
    ai && index && gray
      ? search({ ai, index }, gray).then(
          ([r, op]) => {
            timing.image = since(started);
            side.onepiece = op ?? null;
            return r;
          },
          (e: unknown) => {
            console.error("Kartenscanner (Bildvergleich)", e instanceof Error ? e.message : e);
            return null;
          },
        )
      : Promise.resolve(null);

  const { data: left, error } = await claimTask;
  if (error) {
    const code = mapDbError(error);
    if (code === "scan_limit_reached" || code === "scan_busy" || code === "scan_credit_empty" || code === "not_authenticated")
      return { error: code, left: code === "scan_limit_reached" || code === "scan_credit_empty" ? 0 : null };
    return { error: "scan_failed", left: null };
  }
  /** Lernfoto (nur bei unsicherem Bildvergleich und mit Zustimmung): Kennung zum Bestätigen beim Speichern */
  let learning: Promise<string | null> | null = null;
  // Preis-Check: Etikett eines Slabs lesen. Das Handy schickt den Ausschnitt nur, wenn über der Karte Schrift zu sehen ist.
  // Nicht beim Messe-Preischeck: Dort ist je Scan nur eine KI-Freigabe möglich, und die braucht die Kartenerkennung.
  const labelEntry = priceMode && !messe ? formData.get("label") : null;
  const label = validScanBlob(labelEntry, MAX_DETAIL_BYTES) ? labelEntry : null;
  const testSlab = !ai && label ? process.env.CARD_SCAN_TEST_SLAB : undefined;
  const slabTask: Promise<Slab | null> = !label
    ? Promise.resolve(null)
    : !ai
      ? Promise.resolve(testSlab ? parseLabel(testSlab) : null)
      : label.arrayBuffer()
          .then((b) => askAboutImage(ai, process.env.CARD_SCAN_MODEL || DEFAULT_SCAN_MODEL, LABEL_PROMPT, { base64: Buffer.from(b).toString("base64"), mime: label.type }))
          .then(parseLabel)
          .catch((e: unknown) => {
            console.error("Kartenscanner (Etikett)", e instanceof Error ? e.message : e);
            return null;
          });
  /** Ergebnis mit dem Etikett abgleichen; ohne Treffer die Karte über Name und Nummer vom Etikett suchen */
  const withSlab = async (r: { match: ScanMatch } | { error: ScanError }, slab: Slab): Promise<{ match: ScanMatch }> => {
    if ("match" in r && r.match.hits.length > 0) return { match: applyLabel(r.match, slab) };
    const reading = { ...slabReading(slab), set_code: null };
    const found = slab.name ? await matchReading(reading).catch(() => null) : null;
    return { match: found ? applyLabel(found, slab) : { reading, hits: [], sure: false } };
  };
  /** Ergebnis mit Zeitmessung zurückgeben (Kartendaten-Zeit ab infoFrom) */
  const done = async (result: { match: ScanMatch } | { error: ScanError }, infoFrom?: number): Promise<ScanActionResult> => {
    const slab = await slabTask;
    const r = slab ? await withSlab(result, slab) : result;
    if (infoFrom !== undefined) timing.info = since(infoFrom);
    timing.total = since(started);
    const learn = learning ? await learning : null;
    // Gäste: Eine nicht erkannte Karte kostet keinen Gratis-Scan
    const missed = !slab && (!("match" in r) || r.match.hits.length === 0);
    const rest = guestClaim && missed ? ((await guestClaim.refund()) ?? guestClaim.left) : (left as number);
    return { ...r, left: rest, timing, ...(slab ? { slab } : {}), ...(usedAlt ? { alt: true } : {}), ...(learn && "match" in r ? { learn } : {}) };
  };

  if (!ai) {
    // Oberflächentest des Preis-Checks mit One Piece: Katalogkarte aus CARD_SCAN_TEST_ONEPIECE (Verweis|Set|Nummer|Name|Sprache)
    const testOnePiece = priceMode ? process.env.CARD_SCAN_TEST_ONEPIECE?.split("|") : undefined;
    if (testOnePiece?.length === 5) {
      const [ref, set, number, name, lang] = testOnePiece;
      const card = { id: ref, game: "onepiece" as const, lang: lang === "ja" ? ("ja" as const) : ("en" as const), ref, set, number, name, emb: 1, fine: 1, score: 1 };
      const m = await toOnePieceMatch({ candidates: [card], sure: true });
      if (m) return done({ match: m });
    }
    const reading = parseReading(testReading!);
    if (!reading) return done({ error: "scan_unreadable" });
    const t = Date.now();
    try {
      return done({ match: await matchReading(reading) }, t);
    } catch (e) {
      console.error("Kartenscanner (Suche)", e instanceof Error ? e.message : e);
      return done({ match: { reading, hits: [], sure: false } }, t);
    }
  }

  const recognized = await recognizeTask;
  // KI-Lesung und Lernfoto nutzen denselben Ausschnitt wie der Bildvergleich
  if (alt && usedAlt) {
    photo = alt.blob;
    base64 = alt.base64;
    const altDetail = formData.get("altdetail");
    detail = validScanBlob(altDetail, MAX_DETAIL_BYTES) ? altDetail : null;
  }
  // Preis-Check mit One-Piece-Karte: Angaben aus dem Katalog, ohne KI-Lesung (die kennt nur Pokémon)
  if (priceMode && onePieceWins(recognized, side.onepiece)) {
    const t = Date.now();
    const m = await toOnePieceMatch(side.onepiece!).catch(() => null);
    if (m) return done({ match: m }, t);
  }
  if (recognized?.sure) {
    const t = Date.now();
    const m = await toScanMatch(recognized).catch(() => null);
    if (m?.sure) return done({ match: m }, t);
  }

  // Slab: Name und Nummer vom Etikett bestätigen eine der vordersten Bild-Karten, dann braucht es keine KI-Lesung der Karte
  const slab = label ? await slabTask : null;
  if (slab && recognized) {
    const reading = slabReading(slab);
    const pick = pickByNumber(recognized.candidates, reading);
    if (pick) {
      const t = Date.now();
      const m = await toScanMatch({ candidates: [pick, ...recognized.candidates.filter((c) => c !== pick)], sure: !numberIsShared(recognized.candidates, reading) }).catch(() => null);
      if (m) return done({ match: m }, t);
    }
  }

  // 2. Nur wenn der Bildvergleich unsicher ist: KI-Lesung (Name, Kürzel, Nummer) und mit dem Bildvergleich abgleichen.
  // Die KI-Lesung ist fast der ganze Preis eines Scans; der Bildvergleich allein kostet so gut wie nichts. Deshalb startet
  // sie erst hier und nicht schon neben dem Bildvergleich (das sparte bei unsicheren Karten etwa 1 s, kostete aber bei
  // jedem Scan die KI, auch wenn der Bildvergleich schon sicher war; Entscheidung Daniel, 11.12.2026).
  const waitFrom = Date.now();
  // Mitglied hat zugestimmt, dass der Scanner aus seinen Fotos lernt: Foto gleichzeitig mit der KI-Lesung speichern
  // Budget and rolling LLM request cap apply before either of the two expensive calls.
  // When busy, prefer a clearly marked candidate instead of inventing an exact card.
  if (messeClaim?.ok && !await messeClaim.reserveAI(detail ? 2 : 1)) {
    if (recognized && (recognized.candidates[0]?.fine ?? 0) >= SHOW_FINE) {
      const m = await toScanMatch(recognized).catch(() => null);
      if (m?.hits.length) return done({ match: { ...m, sure: false } }, waitFrom);
    }
    return done({ error: "messe_scan_busy" });
  }
  const upload = !messe && profile && formData.get("learn") === "1" ? uploadLearningPhoto(supabase, profile.id, photo) : null;
  const detailImage = detail ? { base64: Buffer.from(await detail.arrayBuffer()).toString("base64"), mime: detail.type } : null;
  const read = await readAndMatch(ai, { base64, mime: photo.type }, process.env.CARD_SCAN_MODEL || DEFAULT_SCAN_MODEL, detailImage).then(
    (m) => ({ ok: true as const, match: m }),
    (e: unknown) => {
      console.error("Kartenscanner (KI)", e instanceof Error ? e.message : e);
      return { ok: false as const, match: null };
    },
  );
  timing.reading = since(waitFrom);
  if (upload) learning = upload.then((path) => (path ? registerLearningPhoto(supabase, path, recognized, read.match) : null));
  const t = Date.now();
  if (!read.ok && !recognized) return done({ error: "scan_failed" });
  const match: ScanMatch | null = read.match;
  if (match && recognized) {
    // Gelesene Nummer passt zu einer der vordersten Bild-Karten: beide Verfahren bestätigen sich (Kürzel egal)
    const byNumber = pickByNumber(recognized.candidates, match.reading);
    if (byNumber) {
      const m = await toScanMatch({ candidates: [byNumber, ...recognized.candidates.filter((c) => c !== byNumber)], sure: !numberIsShared(recognized.candidates, match.reading) }).catch(() => null);
      if (m) return done({ match: m }, t);
    }
  }
  if (match) {
    const agreed = agree(match, recognized);
    // Die Lesung zeigt eine Karte, die der Bildvergleich nicht vorn sieht, das Bild ist aber sehr eindeutig:
    // dem Bild trauen (die KI erfindet bei Schwert & Schild oft ein Kürzel und landet bei einer fremden Karte)
    // (agree gibt die Lesung unverändert zurück, wenn keine ihrer Karten unter den vordersten Bild-Kandidaten steht)
    if (recognized && agreed === match && (recognized.candidates[0]?.fine ?? 0) >= STRONG_FINE) {
      const m = await toScanMatch(recognized).catch(() => null);
      if (m) return done({ match: { ...m, sure: false } }, t);
    }
    if (agreed.sure || !recognized) return done({ match: agreed }, t);
    // Name gelesen, aber Nummer nicht eindeutig: unter den Bild-Kandidaten die Karten mit diesem Namen nehmen
    const named = filterByName(recognized, match.reading);
    const byName = named ? await toScanMatch(named).catch(() => null) : null;
    return done({ match: byName ?? agreed }, t);
  }
  // KI liest nichts, der Bildvergleich hat aber einen brauchbaren Treffer: zur Auswahl zeigen (nicht sicher)
  if (recognized && (recognized.candidates[0]?.fine ?? 0) >= SHOW_FINE) {
    const m = await toScanMatch(recognized).catch(() => null);
    if (m) return done({ match: { ...m, sure: false } }, t);
  }
  return done({ error: "scan_unreadable" });
}

/**
 * QR-Code auf der Rückseite eines PSA-Slabs: Karte, Note und POP-Zahl bei PSA nachschlagen. Kostet keinen Scan.
 * Nur für angemeldete Mitglieder, damit die 100 Abfragen am Tag nicht von außen aufgebraucht werden.
 */
export async function psaCard(cert: string): Promise<{ slab: Slab; hits: ScanMatch["hits"] } | null> {
  if (typeof cert !== "string") return null;
  const profile = await getMyProfile();
  if (!profile?.nickname || !canUseScanner(profile)) return null;
  const slab = await psaSlab(cert);
  if (!slab) return null;
  const onepiece = /^(OP|ST|EB|PRB)\d{2}-/.test(slab.number ?? "");
  const found = onepiece ? null : await matchReading({ ...slabReading(slab), set_code: null }).catch(() => null);
  return { slab, hits: found ? hitsForCert(applyLabel(found, slab).hits, slab) : [] };
}

/** Preis der gerade gescannten Karte ohne Konto (nur im Browser, der schon einen Gratis-Scan gemacht hat) */
export async function guestCardPrices(cardId: string): Promise<CardPrices | null> {
  if (typeof cardId !== "string" || (!(await isScanGuest()) && !(await messeScanActive()))) return null;
  return getCardPrices(cardId);
}

/** Cardmarket-Preise einer Karte für den Scanner (nur für angemeldete Mitglieder) */
export async function cardPrices(cardId: string): Promise<CardPrices | null> {
  if (typeof cardId !== "string" || !(await getMyProfile())) return null;
  return getCardPrices(cardId);
}
