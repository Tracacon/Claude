import "server-only";
import { hasMarket, marketFromCardLadder, marketFromPsa, MAX_SALES, type SalesProblem, type SlabMarket, type SlabMarketAnswer } from "@/lib/slab-market";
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

const memory = new Map<string, Found & { at: number }>();
let pausedUntil = 0;
/** Grund der laufenden Pause */
let pausedFor: SalesProblem = { why: "down", detail: null };
let rate: { at: number; usdPerEur: number } | null = null;

const token = () => (process.env.COMPSNIPER_API_KEY ?? "").trim().replace(/^["']|["']$/g, "").replace(/^bearer\s+/i, "").trim();

/** Zwischenspeicher von Cloudflare: gilt für alle Server am selben Standort. Lokal und in Tests nicht vorhanden */
type EdgeCache = { match(url: string): Promise<Response | undefined>; put(url: string, res: Response): Promise<void> };
const edge = () => (globalThis as unknown as { caches?: { default?: EdgeCache } }).caches?.default;
const edgeUrl = (key: string) => `https://slab-verkaeufe.tracacon.internal/v1/${encodeURIComponent(key)}`;

function remember(key: string, answer: Found) {
  if (memory.size >= MAX_CACHED) memory.delete(memory.keys().next().value!);
  memory.set(key, { at: Date.now(), ...answer });
  return answer;
}

type Found = { market: SlabMarket | null; problem: SalesProblem | null };
const found = (market: SlabMarket): Found => ({ market, problem: null });
const failed = (why: SalesProblem["why"], detail: string | null = null): Found => ({ market: null, problem: { why, detail } });

async function read(company: SlabCompany, cert: string): Promise<Found> {
  const apiKey = token();
  if (!apiKey) return failed("key");
  if (!hasMarket({ company, cert })) return failed("unknown");
  const key = `${company}-${cert}`;
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < TTL) return { market: hit.market, problem: hit.problem };
  const saved = await edge()?.match(edgeUrl(key)).then((r) => r?.json() as Promise<SlabMarket> | undefined).catch(() => undefined);
  if (saved) return found(saved);
  if (Date.now() < pausedUntil) return { market: null, problem: pausedFor };

  const path = company === "PSA"
    ? `/v1/psa/cert?${new URLSearchParams({ cert, count: String(MAX_SALES) })}`
    : `/v1/cardladder/cert?${new URLSearchParams({ cert, grader: company.toLowerCase(), count: String(MAX_SALES) })}`;
  try {
    const res = await fetch(API + path, { signal: AbortSignal.timeout(TIMEOUT), headers: { Accept: "application/json", Authorization: `Bearer ${apiKey}` }, cache: "no-store" });
    if (res.status === 404) {
      return remember(key, failed("unknown", "404"));
    }
    if (!res.ok) {
      // Nie den Zugang ins Protokoll schreiben
      console.error("Slab-Verkäufe: Antwort", res.status);
      const code = ((await res.json().catch(() => null)) as { code?: unknown } | null)?.code;
      const detail = [res.status, typeof code === "string" && /^[a-z_]{1,40}$/.test(code) ? code : null].filter(Boolean).join(" ");
      const answer = failed([401, 403].includes(res.status) ? "denied" : [402, 429].includes(res.status) ? "quota" : "down", detail);
      if ([401, 402, 403, 429].includes(res.status)) {
        pausedUntil = Date.now() + PAUSE;
        pausedFor = answer.problem!;
      }
      return answer;
    }
    const answer = await res.json();
    const market = company === "PSA" ? marketFromPsa(cert, answer) : marketFromCardLadder(company, cert, answer);
    if (!market) return remember(key, failed("unreadable"));
    // Waren nur die Verkäufe nicht abrufbar, beim nächsten Mal neu fragen
    if (market.salesKnown) {
      remember(key, found(market));
      await edge()?.put(edgeUrl(key), Response.json(market, { headers: { "Cache-Control": `public, max-age=${TTL / 1000}` } })).catch(() => {});
    }
    return found(market);
  } catch (e) {
    const name = e instanceof Error ? e.name : "Fehler";
    console.error("Slab-Verkäufe", name);
    return failed(name === "TimeoutError" ? "timeout" : "down", name);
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

/** Verkäufe zur Nummer und, wenn es keine gibt, der Grund dafür */
export async function slabMarketOrProblem(company: SlabCompany, cert: string): Promise<{ sales: SlabMarketAnswer | null; problem: SalesProblem | null }> {
  const { market, problem } = await read(company, cert);
  return { sales: market && { market, usdPerEur: market.sales.length > 0 ? await usdPerEur() : null }, problem };
}

export async function slabMarket(company: SlabCompany, cert: string): Promise<SlabMarketAnswer | null> {
  return (await slabMarketOrProblem(company, cert)).sales;
}
