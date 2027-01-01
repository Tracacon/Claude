import { getCloudflareContext } from "@opennextjs/cloudflare";
import { z } from "zod";
import { readEntry, readEntryTicket, type PublicEntryState } from "@/lib/entry-data";
import type { RateLimiter } from "@/lib/rate-limit";

const clientHeaders = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
const cacheSeconds = 2;
const inFlight = new Map<string, Promise<PublicEntryState | null>>();

function sharedRequest(id: string, desk: boolean) {
  const cacheKey = `${id}:${desk}`;
  const running = inFlight.get(cacheKey);
  if (running) return running;
  if (inFlight.size >= 100) throw Error("entry status busy");
  const task = readEntry(id, false, false, desk).finally(() => inFlight.delete(cacheKey));
  inFlight.set(cacheKey, task);
  return task;
}

export async function GET(request: Request, { params }: RouteContext<"/api/einlass/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return Response.json(null, { status: 404, headers: clientHeaders });

  // Öffentliche, identische Statusdaten im selben Funknetz ausliefern, ohne private Sessions zu cachen.
  const url = new URL(request.url);
  const desk = url.searchParams.get("tageskasse") === "1";
  const number = url.searchParams.get("nummer");
  const key = new Request(new URL(`/api/einlass/${id.toLowerCase()}${desk ? "?tageskasse=1" : ""}`, url));
  const cf = (() => { try { return getCloudflareContext(); } catch { return null; } })();
  const limiter = (cf?.env as { RL_IP_FLOOD?: RateLimiter } | undefined)?.RL_IP_FLOOD;
  const ip = request.headers.get("cf-connecting-ip");
  async function allowed() {
    if (!limiter || !ip) return true;
    return (await limiter.limit({ key: `entry:${ip}` }).catch(() => ({ success: true }))).success;
  }
  if (number !== null) {
    if (!await allowed()) return Response.json(null, { status: 429, headers: clientHeaders });
    if (!/^[1-9]\d{0,8}$/.test(number)) return Response.json(null, { status: 400, headers: clientHeaders });
    try {
      return Response.json({ ready: await readEntryTicket(id, desk, Number(number)) }, { headers: clientHeaders });
    } catch {
      return Response.json(null, { status: 503, headers: clientHeaders });
    }
  }
  const cache = (globalThis.caches as (CacheStorage & { default?: Cache }) | undefined)?.default;
  let state: PublicEntryState | null;
  try {
    const hit = await cache?.match(key).catch(() => undefined);
    if (hit) state = (await hit.json() as { state: PublicEntryState | null }).state;
    else {
      // Hundreds of visitors can share one Wi-Fi IP. Cache hits read the same public snapshot; only uncached requests reach the database or rate limiter.
      if (!await allowed()) return Response.json(null, { status: 429, headers: clientHeaders });
      state = await sharedRequest(id.toLowerCase(), desk);
      if (state && cache && cf) {
        const response = Response.json({ state }, { headers: { "Cache-Control": `public, max-age=${cacheSeconds}` } });
        cf.ctx.waitUntil(cache.put(key, response).catch(() => undefined));
      }
    }
  } catch {
    return Response.json(null, { status: 503, headers: clientHeaders });
  }
  return Response.json({ state: state ? { ...state, confirmedAt: state.serverNow, serverNow: new Date().toISOString() } : null }, { headers: clientHeaders });
}
