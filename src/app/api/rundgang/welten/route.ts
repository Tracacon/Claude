import { eventDay } from "@/lib/event-format";
import { worldEnabled } from "@/lib/world-maps";
import { getWorldMaps } from "@/lib/world-maps-data";

/** Map-Auswahl im Spiel: nur öffentliche Angaben zu veröffentlichten Terminen. */
export async function GET(request: Request) {
  if (!worldEnabled(process.env.RUNDGANG_TEST)) return new Response(null, { status: 404 });
  const locale = new URL(request.url).searchParams.get("sprache") === "en" ? "en" : "de";
  const maps = (await getWorldMaps()).map((map) => {
    const [name, ort] = map.config.location.split(" · ");
    return {
      id: map.event.id,
      name,
      ort,
      datum: eventDay(map.event, locale),
      status: map.status,
      bild: map.config.preview,
      termin: `/${locale}${map.eventHref}`,
      spiel: map.playHref && `/${locale}${map.playHref}`,
    };
  });
  return Response.json({ maps }, { headers: { "Cache-Control": "private, no-store" } });
}
