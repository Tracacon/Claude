import { z } from "zod";
import { readMonitorFigurePicture } from "@/lib/entry-data";
import { figureImageType } from "../../../../../../../workers/rundgang-figur-format.js";

/** Ein Figurenbild. Freigegebene für alle, ungeprüfte nur mit ?team=1 für angemeldete Teammitglieder. */
export async function GET(request: Request, { params }: RouteContext<"/api/einlass/[id]/figuren/[figur]">) {
  const { figur } = await params;
  const team = new URL(request.url).searchParams.get("team") === "1";
  const gone = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  if (!z.uuid().safeParse(figur).success) return gone(404);
  try {
    const picture = await readMonitorFigurePicture(figur, team);
    const bytes = picture ? new Uint8Array(Buffer.from(picture, "base64")) : null;
    const type = bytes && figureImageType(bytes);
    if (!bytes || !type) return gone(404);
    return new Response(bytes, { headers: {
      "Content-Type": type, "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      // Kurz halten, damit eine zurückgezogene Figur bald überall verschwindet
      "Cache-Control": team ? "private, no-store" : "public, max-age=120",
    } });
  } catch {
    return gone(503);
  }
}
