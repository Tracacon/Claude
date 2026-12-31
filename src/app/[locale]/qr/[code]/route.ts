import { NextResponse, type NextRequest } from "next/server";
import { routing } from "@/i18n/routing";
import { getMyProfile } from "@/lib/auth";
import { pausedDealerChallengeStation } from "@/lib/dealer-challenge-data";
import { physicalScan } from "@/lib/event-pass/physical-visit";
import { PENDING_STATION_COOKIE, pendingCookie, runStation } from "@/lib/stations";
import { STATION_CODE_PATTERN } from "@/lib/stations-shared";

/**
 * Ziel der QR-Codes an Messe-Stationen: /qr/<code>.
 * Angemeldet → Station sofort einlösen und Ergebnis zeigen.
 * Nicht angemeldet → Code merken, anmelden oder registrieren, danach wird automatisch eingelöst.
 */
export async function GET(request: NextRequest, ctx: { params: Promise<{ locale: string; code: string }> }) {
  const { locale: rawLocale, code: rawCode } = await ctx.params;
  const locale = (routing.locales as readonly string[]).includes(rawLocale) ? rawLocale : routing.defaultLocale;
  const code = rawCode.toLowerCase();
  // Relativ weiterleiten, damit der Hostname genau so bleibt, wie er aufgerufen wurde
  const to = (path: string) => new NextResponse(null, { status: 303, headers: { Location: `/${locale}${path}` } });

  if (!STATION_CODE_PATTERN.test(code)) return to("/stationen?fehler=station_invalid");

  if (await pausedDealerChallengeStation(code)) return to("/stationen?fehler=station_closed");

  const arrival = await physicalScan(request, locale, "station", code);
  if (arrival) return arrival;

  const profile = await getMyProfile();
  if (!profile || !profile.nickname) {
    const res = to(profile ? "/willkommen?station=1" : "/anmelden?station=1");
    res.cookies.set(PENDING_STATION_COOKIE, code, pendingCookie(request.nextUrl.protocol === "https:"));
    return res;
  }
  return to(await runStation(code));
}
