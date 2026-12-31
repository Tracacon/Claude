import { getCloudflareContext } from "@opennextjs/cloudflare";
import { z } from "zod";
import { getMyProfile } from "@/lib/auth";
import type { RateLimiter } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { figureImageType } from "../../../../workers/rundgang-figur-format.js";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const stop = (status: number) => new Response(null, { status, headers });

/** Angemeldetes Mitglied und gültiger Termin, sonst die passende Absage */
async function access(request: Request) {
  const event = new URL(request.url).searchParams.get("termin") ?? "";
  if (!z.uuid().safeParse(event).success) return { stop: stop(400) };
  if (request.method !== "GET" && request.headers.get("Origin") !== new URL(request.url).origin) return { stop: stop(403) };
  const profile = await getMyProfile();
  if (!profile) return { stop: stop(401) };
  if (!profile.nickname) return { stop: stop(403) };
  return { event, user: profile.id, supabase: await createClient() };
}

/** Eigener Stand: null, pending, approved, rejected oder closed (Termin vorbei) */
export async function GET(request: Request) {
  const a = await access(request);
  if (a.stop) return a.stop;
  const { data, error } = await a.supabase.rpc("monitor_figure_mine", { p_event: a.event });
  return error ? stop(503) : Response.json({ status: data }, { headers });
}

/** Häkchen gesetzt: Bild zur Prüfung durch das Team einreichen */
export async function POST(request: Request) {
  const a = await access(request);
  if (a.stop) return a.stop;
  const env = (() => { try { return getCloudflareContext().env as { RL_RUNDGANG_FOTO?: RateLimiter }; } catch { return null; } })();
  if (env?.RL_RUNDGANG_FOTO && !(await env.RL_RUNDGANG_FOTO.limit({ key: `monitor:${a.user}` }).catch(() => ({ success: true }))).success) return stop(429);
  if (Number(request.headers.get("Content-Length")) > 101_000) return stop(413);
  const picture = ((await request.json().catch(() => null)) as { picture?: unknown } | null)?.picture;
  if (typeof picture !== "string" || picture.length > 100_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(picture)
      || !figureImageType(new Uint8Array(Buffer.from(picture, "base64")))) return stop(415);
  const { data, error } = await a.supabase.rpc("monitor_figure_submit", { p_event: a.event, p_picture: picture, p_consent: true });
  if (error) return stop(503);
  return ["pending", "approved", "rejected"].includes(data) ? Response.json({ status: data }, { headers }) : stop(409);
}

/** Häkchen entfernt: Eintrag und Bild löschen */
export async function DELETE(request: Request) {
  const a = await access(request);
  if (a.stop) return a.stop;
  const { error } = await a.supabase.rpc("monitor_figure_withdraw", { p_event: a.event });
  return error ? stop(503) : Response.json({ status: null }, { headers });
}
