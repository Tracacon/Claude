import { NextResponse, type NextRequest } from "next/server";
import { routing } from "@/i18n/routing";
import { getMyProfile } from "@/lib/auth";
import { RETURN_COOKIE, pendingCookie } from "@/lib/stations";
import { RETURN_TARGETS, isReturnTarget } from "@/lib/stations-shared";

/**
 * Einstieg in die App mit Rückweg, z. B. aus dem Messepass: /weiter/preis.
 * Angemeldet → direkt zum Ziel. Nicht angemeldet → Ziel merken, anmelden oder registrieren,
 * danach geht es automatisch zum Ziel (statt ins Profil).
 */
export async function GET(request: NextRequest, ctx: { params: Promise<{ locale: string; ziel: string }> }) {
  const { locale: rawLocale, ziel } = await ctx.params;
  const locale = (routing.locales as readonly string[]).includes(rawLocale) ? rawLocale : routing.defaultLocale;
  const to = (path: string) => new NextResponse(null, { status: 303, headers: { Location: `/${locale}${path}` } });
  if (!isReturnTarget(ziel)) return to("/");

  const profile = await getMyProfile();
  if (profile?.nickname) return to(RETURN_TARGETS[ziel]);
  const res = to(profile ? `/willkommen?weiter=${ziel}` : `/anmelden?weiter=${ziel}`);
  res.cookies.set(RETURN_COOKIE, ziel, pendingCookie(request.nextUrl.protocol === "https:"));
  return res;
}
