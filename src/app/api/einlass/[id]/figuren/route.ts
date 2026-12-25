import { z } from "zod";
import { readMonitorFigures } from "@/lib/entry-data";

const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

/** Vom Team freigegebene Figuren der Gäste für die Messe-Monitore */
export async function GET(_request: Request, { params }: RouteContext<"/api/einlass/[id]/figuren">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return Response.json(null, { status: 404, headers });
  try {
    return Response.json(await readMonitorFigures(id), { headers });
  } catch {
    return Response.json(null, { status: 503, headers });
  }
}
