import { getCloudflareContext } from "@opennextjs/cloudflare";
import { z } from "zod";
import { readEntry, type PublicEntryState } from "@/lib/entry-data";
import type { RateLimiter } from "@/lib/rate-limit";

const clientHeaders = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
const cacheSeconds = 2;
const inFlight = new Map<string, Promise<PublicEntryState | null>>();

function sharedRequest(id: string) {
  const running = inFlight.get(id);
  if (running) return running;
  if (inFlight.size >= 100) throw Error("entry status busy");
  const task = readEntry(id).finally(() => inFlight.delete(id));
  inFlight.set(id, task);
  return task;
}

export async function GET(request: Request, { params }: RouteContext<"/api/einlass/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return Response.json(null, { status: 404, headers: clientHeaders });

  // Öffentliche, identische Statusdaten im selben Funknetz ausliefern, ohne private Sessions zu cachen.
  const key = new Request(new URL(`/api/einlass/${id.toLowerCase()}`, request.url));
  const cf = (() => { try { return getCloudflareContext(); } catch { return null; } })();
  const limiter = (cf?.env as { RL_IP_FLOOD?: RateLimiter } | undefined)?.RL_IP_FLOOD;
  const ip = request.headers.get("cf-connecting-ip");
  if (limiter && ip) {
    const permit = await limiter.limit({ key: `entry:${ip}` }).catch(() => ({ success: true }));
    if (!permit.success) return Response.json(null, { status: 429, headers: clientHeaders });
  }
  const cache = (globalThis.caches as (CacheStorage & { default?: Cache }) | undefined)?.default;
  let state: PublicEntryState | null;
  try {
    const hit = await cache?.match(key).catch(() => undefined);
    if (hit) state = (await hit.json() as { state: PublicEntryState | null }).state;
    else {
      state = await sharedRequest(id.toLowerCase());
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
