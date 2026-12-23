import { NextResponse, type NextRequest } from "next/server";
import { routing } from "@/i18n/routing";
import { getMyProfile } from "@/lib/auth";
import { guestScansLeft } from "@/lib/guest-scan";
import { RETURN_COOKIE, pendingCookie } from "@/lib/stations";
import { resolveReturnTarget } from "@/lib/stations-shared";

/**
 * Einstieg in die App mit Rückweg, z. B. aus dem Messepass: /weiter/preis.
 * Angemeldet → direkt zum Ziel. Nicht angemeldet → Ziel merken, anmelden oder registrieren,
 * danach geht es automatisch zum Ziel (statt ins Profil).
 */
export async function GET(request: NextRequest, ctx: { params: Promise<{ locale: string; ziel: string }> }) {
  const { locale: rawLocale, ziel } = await ctx.params;
  const locale = (routing.locales as readonly string[]).includes(rawLocale) ? rawLocale : routing.defaultLocale;
  const to = (path: string) => new NextResponse(null, { status: 303, headers: { Location: `/${locale}${path}` } });
  const path = resolveReturnTarget(ziel);
  if (!path) return to("/");

  const profile = await getMyProfile();
  if (profile?.nickname) return to(path);
  const register = request.nextUrl.searchParams.get("registrieren") === "1";
  // Preis-Check geht auch ohne Konto (Gratis-Scans), außer jemand möchte ausdrücklich ein Konto anlegen
  if (!profile && ziel === "preis" && !register && (await guestScansLeft()) !== null) return to("/scannen/einstieg");
  const res = to(profile ? `/willkommen?weiter=${ziel}` : register ? "/registrieren" : `/anmelden?weiter=${ziel}`);
  res.cookies.set(RETURN_COOKIE, ziel, pendingCookie(request.nextUrl.protocol === "https:"));
  return res;
}
