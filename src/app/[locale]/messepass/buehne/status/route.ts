import { passConfigured, publicDraw } from "@/lib/event-pass/data";

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  if (!passConfigured()) return Response.json({ draw: null }, { headers });
  try {
    return Response.json({ draw: await publicDraw() }, { headers });
  } catch {
    return Response.json({ draw: null }, { status: 503, headers });
  }
}
