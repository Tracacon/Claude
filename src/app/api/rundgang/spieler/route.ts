import { getMyProfile } from "@/lib/auth";
import { hasTourAccountAccess } from "@/lib/tour-account-access";
import { hasDasKHallPlan } from "@/lib/event-hall-plan";
import { getEvent } from "@/lib/events";
import { getStandShops } from "@/lib/tour-stands-data";
import { tourStands } from "@/lib/tour-stands";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const stop = (status: number) => new Response(null, { status, headers });

/** Verified app identity for the same-origin room. A requested stand never grants access. */
export async function GET(request: Request) {
  if (process.env.RUNDGANG_TEST !== "1") return stop(404);
  const eventId = new URL(request.url).searchParams.get("termin") ?? "";
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(eventId)) return stop(400);
  const profile = await getMyProfile();
  if (!profile) return stop(401);
  if (!hasTourAccountAccess(profile)) return stop(403);
  const event = await getEvent(eventId);
  if (!event || !hasDasKHallPlan(event)) return stop(404);
  const shops = profile.profile_visibility === "public" ? await getStandShops(eventId) : [];
  const own = tourStands([], null, shops).filter(stand => stand.shop?.nickname === profile.nickname);
  const stand = own.length === 1 ? own[0] : null;
  return Response.json({ id: profile.id, nickname: profile.nickname, chatAllowed: true, stand: stand?.nr ?? null,
    name: stand ? stand.shop?.name || stand.name : null }, { headers });
}
