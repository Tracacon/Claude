import "server-only";
import type { CardPrices, PriceSet } from "@/lib/card-prices-shared";

/**
 * Cardmarket-Preise einer Karte aus der Kartendatenbank (TCGdex). Kostenlos, ohne Zugangsschlüssel.
 * Die Zahl der verfügbaren Angebote gibt es dort nicht (nur über einen Partner-Zugang bei Cardmarket).
 */

const API = process.env.TCGDEX_API_URL ?? "https://api.tcgdex.net/v2";
const TIMEOUT = 5_000;
/** Preise ändern sich nur einmal am Tag */
const TTL = 6 * 60 * 60_000;
const MAX_CACHED = 500;

const cache = new Map<string, { at: number; prices: CardPrices | null }>();

export type CardPriceResult = { status: "ok"; prices: CardPrices | null } | { status: "unavailable" };

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null);

function priceSet(raw: Record<string, unknown>, suffix: "" | "-holo"): PriceSet | null {
  const set: PriceSet = {
    trend: num(raw[`trend${suffix}`]),
    low: num(raw[`low${suffix}`]),
    avg1: num(raw[`avg1${suffix}`]),
    avg7: num(raw[`avg7${suffix}`]),
    avg30: num(raw[`avg30${suffix}`]),
  };
  return Object.values(set).some((v) => v !== null) ? set : null;
}

/** Preisangaben aus der Antwort der Kartendatenbank prüfen. "-holo" steht dort für Reverse Holo. */
export function parsePricing(card: unknown): CardPrices | null {
  const cm = (card as { pricing?: { cardmarket?: unknown } } | null)?.pricing?.cardmarket;
  if (!cm || typeof cm !== "object") return null;
  const raw = cm as Record<string, unknown>;
  if (raw.unit !== undefined && raw.unit !== "EUR") return null;
  const id = raw.idProduct;
  const prices: CardPrices = {
    updated: typeof raw.updated === "string" && !Number.isNaN(Date.parse(raw.updated)) ? raw.updated : null,
    idProduct: typeof id === "number" && Number.isInteger(id) && id > 0 ? id : null,
    normal: priceSet(raw, ""),
    reverse: priceSet(raw, "-holo"),
  };
  return prices.normal || prices.reverse || prices.idProduct ? prices : null;
}

/** Trennt einen abgeschlossenen Abruf ohne Preise von einem vorübergehenden Anbieterfehler. */
export async function getCardPricesResult(ref: string): Promise<CardPriceResult> {
  const id = ref.replace(/^tcgdex:/, "");
  if (/^jp-\d{1,8}$/.test(id)) return { status: "ok", prices: null };
  if (!/^[A-Za-z0-9._-]{1,60}$/.test(id)) return { status: "ok", prices: null };
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < TTL) return { status: "ok", prices: hit.prices };
  let prices: CardPrices | null = null;
  try {
    // Internationale Karten stehen unter "en", japanische (z. B. "SV4a-001") nur unter "ja"
    for (const lang of ["en", "ja"]) {
      const res = await fetch(`${API}/${lang}/cards/${encodeURIComponent(id)}`, {
        signal: AbortSignal.timeout(TIMEOUT),
        headers: { Accept: "application/json" },
        // Preise bei Cloudflare eine Stunde zwischenspeichern
        cf: { cacheTtl: 60 * 60, cacheEverything: true },
      } as RequestInit);
      if (res.ok) {
        const card = await res.json();
        // Keine Negativ-Cache-Einträge aus kaputten oder fremden 200-Antworten.
        if (typeof card?.id !== "string" || card.id !== id) return { status: "unavailable" };
        prices = parsePricing(card);
        break;
      }
      if (res.status !== 404) return { status: "unavailable" }; // nicht merken, später noch mal versuchen
    }
  } catch {
    return { status: "unavailable" };
  }
  if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value!);
  cache.set(id, { at: Date.now(), prices });
  return { status: "ok", prices };
}

/** Existing callers only need a possible price; valuation distinguishes missing data from downtime. */
export async function getCardPrices(ref: string): Promise<CardPrices | null> {
  const result = await getCardPricesResult(ref);
  return result.status === "ok" ? result.prices : null;
}
