import "server-only";
import { cleanCert, slabFromPsa, type Slab } from "@/lib/slab";

/**
 * Karte zur PSA-Nummer nachschlagen (öffentliche Schnittstelle von PSA, Zugang in PSA_API_TOKEN).
 * Kostenlos sind 100 Abfragen am Tag für die ganze App. Ohne Zugang, bei erreichter Grenze oder Störung → null,
 * dann scannt man wie bisher die Vorderseite.
 */
const API = process.env.PSA_API_URL ?? "https://api.psacard.com/publicapi";
const TIMEOUT = 6_000;
const TTL = 24 * 60 * 60_000;
const MAX_CACHED = 500;
/** Nach einer Ablehnung (Grenze erreicht, Zugang ungültig) so lange nicht mehr fragen */
const PAUSE = 10 * 60_000;

const cache = new Map<string, { at: number; slab: Slab | null }>();
let pausedUntil = 0;

/** Zugang ohne versehentlich mitkopierte Leerzeichen, Anführungszeichen oder „Bearer“ */
const token = () => (process.env.PSA_API_TOKEN ?? "").trim().replace(/^["']|["']$/g, "").replace(/^bearer\s+/i, "").trim();

export async function psaSlab(input: string): Promise<Slab | null> {
  const cert = cleanCert(input);
  const key = token();
  if (!key || !cert || !/^\d{5,12}$/.test(cert)) return null;
  const hit = cache.get(cert);
  if (hit && Date.now() - hit.at < TTL) return hit.slab;
  if (Date.now() < pausedUntil) return null;
  let slab: Slab | null;
  try {
    const res = await fetch(`${API}/cert/GetByCertNumber/${cert}`, {
      signal: AbortSignal.timeout(TIMEOUT),
      headers: { Accept: "application/json", Authorization: `bearer ${key}` },
      cache: "no-store",
    });
    if (!res.ok) {
      // PSA meldet einen ungültigen Zugang laut Anleitung mit 500; nie den Zugang selbst ins Protokoll schreiben
      console.error("PSA-Abfrage: Antwort", res.status);
      if (res.status === 429 || res.status === 401 || res.status === 403) pausedUntil = Date.now() + PAUSE;
      return null;
    }
    slab = slabFromPsa(cert, await res.json());
  } catch (e) {
    console.error("PSA-Abfrage", e instanceof Error ? e.name : "Fehler");
    return null;
  }
  if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value!);
  cache.set(cert, { at: Date.now(), slab });
  return slab;
}
