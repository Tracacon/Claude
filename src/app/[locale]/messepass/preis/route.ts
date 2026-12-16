import { NextResponse } from "next/server";
import { getMyProfile } from "@/lib/auth";
import { showEventPriceCheck } from "@/lib/event-pass/scanner";
import { FLYER_PRICE_DESTINATION, rememberFlyerPriceCheck } from "@/lib/event-pass/price-entry";
import { routing } from "@/i18n/routing";

export async function GET(request: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale: candidate } = await params;
  const locale = candidate === "en" ? "en" : routing.defaultLocale;
  const profile = await getMyProfile();
  const go = (path: string) => NextResponse.redirect(new URL(`/${locale}${path}`, request.url), {
    headers: { "Cache-Control": "private, no-store" },
  });
  if (showEventPriceCheck(profile)) return go(FLYER_PRICE_DESTINATION);
  if (profile?.nickname) return go("/suche");
  await rememberFlyerPriceCheck();
  return go(profile ? "/willkommen" : "/anmelden?weiter=preis");
}
