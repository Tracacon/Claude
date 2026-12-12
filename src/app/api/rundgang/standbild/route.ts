import { standImageSource } from "@/lib/tour-stands";

const stop = (status: number) => new Response(null, { status, headers: { "Cache-Control": "private, no-store" } });
const TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX = 1_500_000;

/**
 * Logo oder Charakterbild eines Standes für den 3D-Rundgang. Der Rundgang darf Bilder nur von der App selbst laden;
 * hier werden ausschließlich die bekannten Bildquellen (Tracacon-Homepage, eigene Bildablage) durchgereicht.
 */
export async function GET(request: Request) {
  if (process.env.RUNDGANG_TEST !== "1") return stop(404);
  const source = standImageSource(new URL(request.url).searchParams.get("b"), process.env.NEXT_PUBLIC_SUPABASE_URL);
  if (!source) return stop(400);
  let upstream: Response;
  try {
    upstream = await fetch(source, { redirect: "error", signal: AbortSignal.timeout(8000) });
  } catch {
    return stop(502);
  }
  const type = upstream.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() ?? "";
  if (!upstream.ok || !TYPES.has(type)) return stop(upstream.status === 404 ? 404 : 502);
  const body = await upstream.arrayBuffer();
  if (body.byteLength === 0 || body.byteLength > MAX) return stop(502);
  return new Response(body, {
    headers: { "Content-Type": type, "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" },
  });
}
