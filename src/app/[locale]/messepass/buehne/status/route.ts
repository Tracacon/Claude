import { passPublic, publicDraw } from "@/lib/event-pass/data";

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    if (!(await passPublic({ reportFailure: true }))) return Response.json({ draw: null }, { headers });
    return Response.json({ draw: await publicDraw() }, { headers });
  } catch {
    return Response.json({ draw: null }, { status: 503, headers });
  }
}
