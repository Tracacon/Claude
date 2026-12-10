"use server";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getMyProfile, canUseScanner } from "@/lib/auth";
import { matchReading, parseReading, readAndMatch, DEFAULT_SCAN_MODEL, type AiBinding, type ScanMatch } from "@/lib/card-scan";
import { agree, filterByName, recognizeCard, toScanMatch, validGray, type CatalogIndex, type RecognizeResult } from "@/lib/card-recognize";
import { STRONG_FINE } from "@/lib/card-name-match";
import { pickByNumber } from "@/lib/card-number-match";
import { searchByCode, searchCards, type CodeSearchResult } from "@/lib/cards";
import { getCardPrices } from "@/lib/card-prices";
import type { CardPrices } from "@/lib/card-prices-shared";
import { mapDbError } from "@/lib/db-errors";
import type { CardHit } from "@/lib/marketplace";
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
  | "scan_unavailable"
  | "scan_unreadable"
  | "scan_failed";
export type ScanActionResult = ({ match: ScanMatch } | { error: ScanError }) & { left: number | null };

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
async function grayFrom(formData: FormData) {
  const blob = formData.get("gray");
  if (!(blob instanceof Blob) || blob.size === 0 || blob.size > 480 * 480) return null;
  return validGray(new Uint8Array(await blob.arrayBuffer()), Number(formData.get("gw")), Number(formData.get("gh")));
}

/** Mindestwert im Feinvergleich, damit ein unsicherer Bildvergleich-Treffer gezeigt wird, wenn die KI nichts liest */
const SHOW_FINE = 0.4;

/** Wie viele Scans habe ich heute noch? */
export async function getScansLeft(): Promise<number | null> {
  const profile = await getMyProfile();
  if (!profile?.nickname) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_card_scans_left");
  return error ? null : (data as number);
}

/**
 * KI-Kartenscanner: Foto einer Karte lesen und in der Kartendatenbank suchen.
 * Das Foto wird nicht gespeichert. Jeder Scan zählt für die Tagesgrenze (siehe Migration 20261206140000).
 */
export async function scanCard(formData: FormData): Promise<ScanActionResult> {
  const profile = await getMyProfile();
  if (!profile?.nickname) return { error: "not_authenticated", left: null };
  // Vorerst nur für Team und Admins; die Oberfläche zeigt den Scanner anderen gar nicht
  if (!canUseScanner(profile)) return { error: "scan_unavailable", left: null };

  const photo = formData.get("photo");
  if (!validScanBlob(photo, MAX_SCAN_BYTES)) return { error: "scan_image_invalid", left: null };
  // Nahaufnahme ist nur eine Hilfe: passt sie nicht, wird ohne sie gelesen
  const detailEntry = formData.get("detail");
  const detail = validScanBlob(detailEntry, MAX_DETAIL_BYTES) ? detailEntry : null;

  const ai = aiBinding();
  // Nur für die Oberflächentests: feste Antwort statt KI (nie in Cloudflare eingetragen)
  const testReading = !ai ? process.env.CARD_SCAN_TEST_READING : undefined;
  if (!ai && !testReading) return { error: "scan_unavailable", left: null };

  const supabase = await createClient();
  // Erst den Scan zählen, dann die KI fragen: so kostet niemand über die Tagesgrenze hinaus etwas
  const { data: left, error } = await supabase.rpc("claim_card_scan");
  if (error) {
    const code = mapDbError(error);
    if (code === "scan_limit_reached" || code === "scan_busy" || code === "not_authenticated") return { error: code, left: code === "scan_limit_reached" ? 0 : null };
    return { error: "scan_failed", left: null };
  }

  if (!ai) {
    const reading = parseReading(testReading!);
    if (!reading) return { error: "scan_unreadable", left: left as number };
    try {
      return { match: await matchReading(reading), left: left as number };
    } catch (e) {
      console.error("Kartenscanner (Suche)", e instanceof Error ? e.message : e);
      return { match: { reading, hits: [], sure: false }, left: left as number };
    }
  }

  const base64 = Buffer.from(await photo.arrayBuffer()).toString("base64");

  // KI-Lesung (Name, Kürzel, Nummer) und Bildvergleich laufen gleichzeitig: Ist der Bildvergleich unsicher,
  // ist die Lesung schon (fast) fertig, statt erst jetzt zu beginnen. Ist er sicher, wird auf die Lesung nicht gewartet.
  const detailImage = detail ? { base64: Buffer.from(await detail.arrayBuffer()).toString("base64"), mime: detail.type } : null;
  const readingTask = readAndMatch(ai, { base64, mime: photo.type }, process.env.CARD_SCAN_MODEL || DEFAULT_SCAN_MODEL, detailImage).then(
    (m) => ({ ok: true as const, match: m }),
    (e: unknown) => {
      console.error("Kartenscanner (KI)", e instanceof Error ? e.message : e);
      return { ok: false as const, match: null };
    },
  );

  // 1. Eigene Erkennung per Bildvergleich (schnell). Ist sie sicher, ist die Karte gefunden.
  const index = catalogIndex();
  const gray = index ? await grayFrom(formData) : null;
  let recognized: RecognizeResult | null = null;
  if (index && gray) {
    try {
      recognized = await recognizeCard({ ai, index }, { base64, mime: photo.type }, gray, { game: "pokemon" });
      if (recognized.sure) {
        const m = await toScanMatch(recognized);
        if (m?.sure) return { match: m, left: left as number };
      }
    } catch (e) {
      console.error("Kartenscanner (Bildvergleich)", e instanceof Error ? e.message : e);
    }
  }

  // 2. Sonst die Lesung der KI mit dem Bildvergleich abgleichen
  const read = await readingTask;
  if (!read.ok && !recognized) return { error: "scan_failed", left: left as number };
  const match: ScanMatch | null = read.match;
  if (match && recognized) {
    // Gelesene Nummer passt zu einer der vordersten Bild-Karten: beide Verfahren bestätigen sich (Kürzel egal)
    const byNumber = pickByNumber(recognized.candidates, match.reading);
    if (byNumber) {
      const m = await toScanMatch({ candidates: [byNumber, ...recognized.candidates.filter((c) => c !== byNumber)], sure: true }).catch(() => null);
      if (m) return { match: m, left: left as number };
    }
  }
  if (match) {
    const agreed = agree(match, recognized);
    // Die Lesung zeigt eine Karte, die der Bildvergleich nicht vorn sieht, das Bild ist aber sehr eindeutig:
    // dem Bild trauen (die KI erfindet bei Schwert & Schild oft ein Kürzel und landet bei einer fremden Karte)
    // (agree gibt die Lesung unverändert zurück, wenn keine ihrer Karten unter den vordersten Bild-Kandidaten steht)
    if (recognized && agreed === match && (recognized.candidates[0]?.fine ?? 0) >= STRONG_FINE) {
      const m = await toScanMatch(recognized).catch(() => null);
      if (m) return { match: { ...m, sure: false }, left: left as number };
    }
    if (agreed.sure || !recognized) return { match: agreed, left: left as number };
    // Name gelesen, aber Nummer nicht eindeutig: unter den Bild-Kandidaten die Karten mit diesem Namen nehmen
    const named = filterByName(recognized, match.reading);
    const byName = named ? await toScanMatch(named).catch(() => null) : null;
    return { match: byName ?? agreed, left: left as number };
  }
  // KI liest nichts, der Bildvergleich hat aber einen brauchbaren Treffer: zur Auswahl zeigen (nicht sicher)
  if (recognized && (recognized.candidates[0]?.fine ?? 0) >= SHOW_FINE) {
    const m = await toScanMatch(recognized).catch(() => null);
    if (m) return { match: { ...m, sure: false }, left: left as number };
  }
  return { error: "scan_unreadable", left: left as number };
}

/** Cardmarket-Preise einer Karte für den Scanner (nur für angemeldete Mitglieder) */
export async function cardPrices(cardId: string): Promise<CardPrices | null> {
  if (typeof cardId !== "string" || !(await getMyProfile())) return null;
  return getCardPrices(cardId);
}
