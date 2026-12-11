import { getMyProfile } from "@/lib/auth";
import { publicDraw } from "@/lib/event-pass/data";
import { canTestPass, testEventSlug } from "@/lib/event-pass/model";

export async function GET(_: Request, { params }: { params: Promise<{ probe: string }> }) {
  const headers = { "Cache-Control": "private, no-store" };
  const { probe } = await params;
  if (!testEventSlug(probe) || !canTestPass(await getMyProfile())) {
    return Response.json({ draw: null }, { status: 404, headers });
  }
  try {
    return Response.json({ draw: await publicDraw(probe) }, { headers });
  } catch {
    return Response.json({ draw: null }, { status: 503, headers });
  }
}
