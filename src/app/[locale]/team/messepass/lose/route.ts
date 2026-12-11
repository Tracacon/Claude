import { getMyProfile } from "@/lib/auth";
import { rounds } from "@/lib/event-pass/data";
import { flyerTallies } from "@/lib/event-pass/flyer-data";
import { canTestPass } from "@/lib/event-pass/model";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  if (!canTestPass(await getMyProfile())) return Response.json({}, { status: 404, headers });
  try {
    const pool = await rounds({ reportFailure: true, staff: true });
    return Response.json({ tallies: await flyerTallies(pool) }, { headers });
  } catch {
    return Response.json({}, { status: 503, headers });
  }
}
