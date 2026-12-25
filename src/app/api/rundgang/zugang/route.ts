import { getMyProfile } from "@/lib/auth";
import { hasTourAccountAccess } from "@/lib/tour-account-access";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

/** Keine Session und keine Zugangsdaten verlassen die App. Nur die eigene Identität. */
export async function GET() {
  if (process.env.RUNDGANG_TEST !== "1") return new Response(null, { status: 404, headers });
  const profile = await getMyProfile();
  if (!profile) return new Response(null, { status: 401, headers });
  if (!hasTourAccountAccess(profile) || (profile.role !== "team" && profile.role !== "admin")) {
    return new Response(null, { status: 403, headers });
  }
  return Response.json({ id: profile.id, nickname: profile.nickname, role: profile.role, chatAllowed: true, photoEnabled: process.env.RUNDGANG_FOTO_TEST === "1" }, { headers });
}
