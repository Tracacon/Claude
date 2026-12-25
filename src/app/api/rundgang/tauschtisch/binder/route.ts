import { getMyProfile } from "@/lib/auth";
import { getMyBinders } from "@/lib/binders";
import { getEvent } from "@/lib/events";
import { hasDasKHallPlan } from "@/lib/event-hall-plan";
import { UUID_PATTERN } from "@/lib/marketplace";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const stop = (status: number) => new Response(null, { status, headers });

/** Only the authenticated owner's already public binders are selectable.
 * The existing binder page still checks visibility and blocking on every view. */
export async function GET(request: Request) {
  if (process.env.RUNDGANG_TEST !== "1") return stop(404);
  const eventId = new URL(request.url).searchParams.get("termin") ?? "";
  if (!UUID_PATTERN.test(eventId)) return stop(400);
  const profile = await getMyProfile();
  if (!profile?.nickname) return stop(401);
  const event = await getEvent(eventId);
  if (!event || !hasDasKHallPlan(event)) return stop(404);
  const binders = profile.profile_visibility === "public" ? (await getMyBinders())
    .filter(b => b.visibility === "public").map(b => ({ id: b.id, name: b.name })) : [];
  return Response.json({ user: profile.id, nickname: profile.nickname, binders }, { headers });
}
