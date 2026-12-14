import { getChallengeBoard } from "@/lib/dealer-challenge-data";
import { hasDasKHallPlan } from "@/lib/event-hall-plan";
import { getEvent } from "@/lib/events";
import { getStandShops } from "@/lib/tour-stands-data";
import { tourStands } from "@/lib/tour-stands";

const headers = { "Cache-Control": "private, max-age=60", Vary: "Cookie" };
const stop = (status: number) => new Response(null, { status, headers: { "Cache-Control": "private, no-store" } });

/** Händlerstände für den 3D-Rundgang: nur, was auch der Hallenplan und die Profile in der App zeigen. */
export async function GET(request: Request) {
  if (process.env.RUNDGANG_TEST !== "1") return stop(404);
  const id = new URL(request.url).searchParams.get("termin") ?? "";
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return stop(400);
  const event = await getEvent(id);
  if (!event || !hasDasKHallPlan(event)) return stop(404);
  const [board, shops] = await Promise.all([getChallengeBoard(id), getStandShops(id)]);
  return Response.json({ staende: tourStands(event.details?.dealers ?? [], board, shops, event.details?.floor_brands) }, { headers });
}
