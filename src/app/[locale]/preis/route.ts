import { NextResponse } from "next/server";
import { getMyProfile } from "@/lib/auth";
import { showEventPriceCheck } from "@/lib/event-pass/scanner";
import { FLYER_PRICE_DESTINATION } from "@/lib/event-pass/price-entry";
import { redeemMesseScan, messeScanActive } from "@/lib/messe-scan";
import { MESSE_SCAN_COOKIE } from "@/lib/messe-scan-token";
import { routing } from "@/i18n/routing";

/** Kurze Adresse für den gedruckten QR-Code: angemeldet direkt in den Preis-Check, sonst zum Testen ohne Konto. */
export async function GET(request: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params;
  const locale = raw === "en" ? "en" : routing.defaultLocale;
  const code = new URL(request.url).searchParams.get("messe");
  const grant = code ? await redeemMesseScan(code).catch(() => null) : null;
  if (grant || await messeScanActive().catch(() => false)) {
    const res = new NextResponse(null, { status: 303, headers: { Location: `/${locale}/scannen/messe`, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
    if (grant) res.cookies.set(MESSE_SCAN_COOKIE, grant, { path: "/", httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 24 * 3600 });
    return res;
  }
  const path = showEventPriceCheck(await getMyProfile()) ? FLYER_PRICE_DESTINATION : "/scannen/einstieg";
  return new NextResponse(null, { status: 303, headers: { Location: `/${locale}${path}`, "Cache-Control": "private, no-store" } });
}
