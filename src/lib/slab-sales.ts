import "server-only";
import { hasMarket, marketFromCardLadder, marketFromPsa, MAX_SALES, type SlabMarket, type SlabMarketAnswer } from "@/lib/slab-market";
import type { SlabCompany } from "@/lib/slab";

/**
 * Letzte Verkäufe zur Nummer eines Slabs über CompSniper (bezahlter Anbieter, Zugang in COMPSNIPER_API_KEY).
 * Jede beantwortete Nummer zählt als eine Abfrage vom Monatskontingent (kostenlos 100 für die ganze App), daher merkt
 * sich die App Antworten 24 Stunden. Ohne Zugang, bei leerem Kontingent oder Störung → null, dann bleiben die Links.
 */
const API = process.env.COMPSNIPER_API_URL ?? "https://api.compsniper.com";
const ECB = process.env.ECB_RATES_URL ?? "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
/** Der Anbieter liest die Verkäufe beim ersten Mal live, das kann dauern */
const TIMEOUT = 20_000;
const TTL = 24 * 60 * 60_000;
const MAX_CACHED = 500;
const PAUSE = 10 * 60_000;

const memory = new Map<string, { at: number; market: SlabMarket | null }>();
let pausedUntil = 0;
let rate: { at: number; usdPerEur: number } | null = null;

const token = () => (process.env.COMPSNIPER_API_KEY ?? "").trim().replace(/^["']|["']$/g, "").replace(/^bearer\s+/i, "").trim();

/** Zwischenspeicher von Cloudflare: gilt für alle Server am selben Standort. Lokal und in Tests nicht vorhanden */
type EdgeCache = { match(url: string): Promise<Response | undefined>; put(url: string, res: Response): Promise<void> };
const edge = () => (globalThis as unknown as { caches?: { default?: EdgeCache } }).caches?.default;
const edgeUrl = (key: string) => `https://slab-verkaeufe.tracacon.internal/v1/${encodeURIComponent(key)}`;

function remember(key: string, market: SlabMarket | null) {
  if (memory.size >= MAX_CACHED) memory.delete(memory.keys().next().value!);
  memory.set(key, { at: Date.now(), market });
}

async function read(company: SlabCompany, cert: string): Promise<SlabMarket | null> {
  const apiKey = token();
  if (!apiKey || !hasMarket({ company, cert })) return null;
  const key = `${company}-${cert}`;
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.market;
  const saved = await edge()?.match(edgeUrl(key)).then((r) => r?.json() as Promise<SlabMarket> | undefined).catch(() => undefined);
  if (saved) return saved;
  if (Date.now() < pausedUntil) return null;

  const path = company === "PSA"
    ? `/v1/psa/cert?${new URLSearchParams({ cert, count: String(MAX_SALES) })}`
    : `/v1/cardladder/cert?${new URLSearchParams({ cert, grader: company.toLowerCase(), count: String(MAX_SALES) })}`;
  try {
    const res = await fetch(API + path, { signal: AbortSignal.timeout(TIMEOUT), headers: { Accept: "application/json", Authorization: `Bearer ${apiKey}` }, cache: "no-store" });
    if (res.status === 404) {
      remember(key, null);
      return null;
    }
    if (!res.ok) {
      // Nie den Zugang ins Protokoll schreiben
      console.error("Slab-Verkäufe: Antwort", res.status);
      if ([401, 402, 403, 429].includes(res.status)) pausedUntil = Date.now() + PAUSE;
      return null;
    }
    const answer = await res.json();
    const market = company === "PSA" ? marketFromPsa(cert, answer) : marketFromCardLadder(company, cert, answer);
    // Waren nur die Verkäufe nicht abrufbar, beim nächsten Mal neu fragen
    if (!market || market.salesKnown) remember(key, market);
    if (market?.salesKnown) {
      await edge()?.put(edgeUrl(key), Response.json(market, { headers: { "Cache-Control": `public, max-age=${TTL / 1000}` } })).catch(() => {});
    }
    return market;
  } catch (e) {
    console.error("Slab-Verkäufe", e instanceof Error ? e.name : "Fehler");
    return null;
  }
}

/** Tageskurs der Europäischen Zentralbank; nicht erreichbar → null, dann stehen die Preise nur in Dollar */
async function usdPerEur(): Promise<number | null> {
  if (rate && Date.now() - rate.at < TTL / 2) return rate.usdPerEur;
  try {
    const res = await fetch(ECB, { signal: AbortSignal.timeout(4_000), cache: "no-store" });
    const n = Number((res.ok ? await res.text() : "").match(/currency=['"]USD['"]\s+rate=['"]([\d.]+)['"]/)?.[1]);
    if (!(n > 0.3 && n < 3)) return null;
    rate = { at: Date.now(), usdPerEur: n };
    return n;
  } catch {
    return null;
  }
}

export async function slabMarket(company: SlabCompany, cert: string): Promise<SlabMarketAnswer | null> {
  const market = await read(company, cert);
  return market && { market, usdPerEur: market.sales.length > 0 ? await usdPerEur() : null };
}
