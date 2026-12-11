import { getMyProfile } from "@/lib/auth";
import { passConfigured, rounds } from "@/lib/event-pass/data";
import { flyerTallies } from "@/lib/event-pass/flyer-data";
import { canTestPass } from "@/lib/event-pass/model";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  if (!passConfigured() || !canTestPass(await getMyProfile())) return Response.json({}, { status: 404, headers });
  try {
    const pool = await rounds({ reportFailure: true });
    if (pool.length !== 2) throw new Error("event-pass rounds not configured");
    return Response.json({ tallies: await flyerTallies(pool) }, { headers });
  } catch {
    return Response.json({}, { status: 503, headers });
  }
}
