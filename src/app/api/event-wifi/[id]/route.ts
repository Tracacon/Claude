import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  "Vary": "Cookie",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};
const schema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("read") }),
  z.strictObject({ action: z.literal("admin") }),
  z.strictObject({
    action: z.literal("save"),
    audience: z.enum(["guest", "dealer", "team"]),
    ssid: z.string().max(32),
    password: z.string().max(128),
    enabled: z.boolean(),
    public_approved: z.boolean(),
    available_from: z.iso.datetime(),
    available_until: z.iso.datetime(),
  }),
]);

export async function POST(request: Request, { params }: RouteContext<"/api/event-wifi/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success ||
      request.headers.get("content-type")?.split(";")[0] !== "application/json" ||
      request.headers.get("origin") !== new URL(request.url).origin) {
    return Response.json({ error: "invalid" }, { status: 400, headers });
  }
  try {
    if (!request.body) return Response.json({ error: "invalid" }, { status: 400, headers });
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 4096) {
          void reader.cancel().catch(() => {});
          return Response.json({ error: "invalid" }, { status: 400, headers });
        }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    const body = JSON.parse(await new Blob(chunks.map(x => new Uint8Array(x))).text());
    const parsed = schema.safeParse(body);
    if (!parsed.success) return Response.json({ error: "invalid" }, { status: 400, headers });
    const supabase = await createClient();
    const input = parsed.data;
    const { data, error } = input.action === "read"
      ? await supabase.rpc("event_wifi_read", { p_event: id, p_credentials: true })
      : input.action === "admin"
      ? await supabase.rpc("event_wifi_admin_read", { p_event: id })
      : await supabase.rpc("event_wifi_admin_save", {
        p_event: id, p_audience: input.audience, p_ssid: input.ssid, p_password: input.password,
        p_enabled: input.enabled, p_public_approved: input.public_approved,
        p_from: input.available_from, p_until: input.available_until,
      });
    if (error) return Response.json({ error: "unavailable" }, { status: error.code === "42501" ? 403 : 400, headers });
    return Response.json({ data }, { headers });
  } catch {
    // No password or request body in errors or logs.
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }
}
