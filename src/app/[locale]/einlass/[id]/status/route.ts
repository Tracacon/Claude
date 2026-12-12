import { getMyProfile } from "@/lib/auth";
import { readEntry } from "@/lib/entry-data";

const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
export async function GET(request: Request, { params }: RouteContext<"/[locale]/einlass/[id]/status">) {
  const { id } = await params;
  const settings = new URL(request.url).searchParams;
  const rehearsal = settings.get("probe") === "1";
  const desk = settings.get("tageskasse") === "1";
  const team = settings.get("team") === "1";
  if (!rehearsal && !team) return Response.json(null, { status: 404, headers });
  const profile = await getMyProfile();
  if (profile?.role !== "team" && profile?.role !== "admin") return Response.json(null, { status: 403, headers });
  try {
    return Response.json({ state: await readEntry(id, rehearsal, team, desk) }, { headers });
  } catch {
    return Response.json(null, { status: 503, headers });
  }
}
