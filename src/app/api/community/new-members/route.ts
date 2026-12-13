import { createClient } from "@supabase/supabase-js";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { isSupabaseConfigured, supabaseEnv } from "@/lib/env";
import { checkRateLimit, type Limiters } from "@/lib/rate-limit";

const officialWebsiteOrigins = new Set(["https://www.tracacon.de", "https://tracacon.de"]);
const nickname = /^[A-Za-z0-9_.-]{3,24}$/;

export async function GET(request: Request) {
  const origin = request.headers.get("Origin");
  const headers = new Headers({ Vary: "Origin", "Cache-Control": "no-store" });

  if (origin && new URL(request.url).origin !== origin) {
    if (!officialWebsiteOrigins.has(origin)) return Response.json({ members: [] }, { status: 403, headers });
    headers.set("Access-Control-Allow-Origin", origin);
  }

  let limits: Limiters = {};
  try {
    limits = getCloudflareContext().env as unknown as Limiters;
  } catch {
    // Bei lokaler Ausführung sind die Cloudflare-Bindungen nicht zwingend vorhanden.
  }
  if (!(await checkRateLimit(limits, { method: "GET", ip: request.headers.get("cf-connecting-ip"), userId: null }))) {
    headers.set("Retry-After", "60");
    return Response.json({ members: [] }, { status: 429, headers });
  }

  if (!isSupabaseConfigured()) return Response.json({ members: [] }, { status: 503, headers });
  const { url, key } = supabaseEnv();
  // Keine Benutzersitzung, keine Cookies, kein Admin-Schlüssel.
  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });
  const { data, error } = await supabase.rpc("website_new_members");
  if (error || !Array.isArray(data)) return Response.json({ members: [] }, { status: 503, headers });

  const members = data
    .filter((member): member is { nickname: string } =>
      member !== null && typeof member === "object" && typeof member.nickname === "string" && nickname.test(member.nickname))
    .slice(0, 8)
    .map(({ nickname }) => ({ nickname }));
  return Response.json({ members }, { headers });
}
