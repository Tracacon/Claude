import { getCloudflareContext } from "@opennextjs/cloudflare";
import { z } from "zod";
import { readParkTimes } from "@/lib/entry-data";
import type { RateLimiter } from "@/lib/rate-limit";

const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

/** Einlasszeiten und genaue Uhr für den Freizeitpark-Monitor. Öffentlich wie der Termin selbst. */
export async function GET(request: Request, { params }: RouteContext<"/api/einlass/[id]/zeiten">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return Response.json(null, { status: 404, headers });
  const cf = (() => { try { return getCloudflareContext(); } catch { return null; } })();
  const env=cf?.env as {RL_IP_FLOOD?:RateLimiter}|undefined;
  const cache=(globalThis.caches as (CacheStorage & {default?:Cache})|undefined)?.default;
  const key=new Request(new URL(`/api/einlass/${id.toLowerCase()}/zeiten`,request.url));
  const hit=await cache?.match(key).catch(()=>undefined);
  if(hit){try{const data=await hit.json() as {times:unknown};return Response.json({times:data.times,now:Date.now()},{headers});}catch{/* invalid cached response; use normal guarded read */}}
  const ip = request.headers.get("cf-connecting-ip");
  if (env?.RL_IP_FLOOD && ip) {
    const permit = await env.RL_IP_FLOOD.limit({ key: `entry:${ip}` }).catch(() => ({ success: true }));
    if (!permit.success) return Response.json(null, { status: 429, headers });
  }
  try {
    const times = await readParkTimes(id);
    if(times&&cache&&cf)cf.ctx.waitUntil(cache.put(key,Response.json({times},{headers:{"Cache-Control":"public,max-age=2"}})).catch(()=>undefined));
    return Response.json({ times, now: Date.now() }, { headers });
  } catch {
    return Response.json(null, { status: 503, headers });
  }
}
