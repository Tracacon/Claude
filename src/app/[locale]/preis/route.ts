import { NextResponse } from "next/server";
import { getMyProfile } from "@/lib/auth";
import { showEventPriceCheck } from "@/lib/event-pass/scanner";
import { FLYER_PRICE_DESTINATION } from "@/lib/event-pass/price-entry";
import { routing } from "@/i18n/routing";

/** Kurze Adresse für den gedruckten QR-Code: angemeldet direkt in den Preis-Check, sonst zum Testen ohne Konto. */
export async function GET(_request: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params;
  const locale = raw === "en" ? "en" : routing.defaultLocale;
  const path = showEventPriceCheck(await getMyProfile()) ? FLYER_PRICE_DESTINATION : "/scannen/einstieg";
  return new NextResponse(null, { status: 303, headers: { Location: `/${locale}${path}`, "Cache-Control": "private, no-store" } });
}
