import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { googleAuthEnabled, googleAuthOrigin, googleRedirect } from "@/lib/google-auth";
import { isEmbeddedAuthBrowser } from "@/lib/google-browser";
import { hasPendingFlyerPriceCheck, rememberFlyerPriceCheck } from "@/lib/event-pass/price-entry";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request, { params }: RouteContext<"/[locale]/anmelden/google">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return googleRedirect("/de/anmelden");
  const login = `/${locale}/anmelden`;
  if (!googleAuthEnabled()) return googleRedirect(login);
  if (request.headers.get("sec-purpose")?.includes("prefetch")) return new Response(null, { status: 204 });

  const price = new URL(request.url).searchParams.get("weiter") === "preis" || await hasPendingFlyerPriceCheck();
  const returnQuery = price ? "&weiter=preis" : "";
  if (isEmbeddedAuthBrowser(request.headers.get("user-agent"))) return googleRedirect(`${login}?google=browser${returnQuery}`);

  try {
    if (price) await rememberFlyerPriceCheck();
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${googleAuthOrigin()}${login}/google/antwort` },
    });
    if (!error && data.url) return googleRedirect(data.url);
  } catch {
    // Die E-Mail-Anmeldung bleibt verfügbar, auch wenn Google nicht erreichbar ist.
  }
  return googleRedirect(`${login}?google=fehler${returnQuery}`);
}
