import { hasLocale } from "next-intl";
import { getPathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { portalMode, portalProvider } from "@/lib/dealer-portal";
import { googleRedirect } from "@/lib/google-auth";
import { postLoginDestination } from "@/lib/post-login";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request, { params }: RouteContext<"/[locale]/haendler/antwort">) {
  const {locale} = await params;
  if (!hasLocale(routing.locales, locale)) return googleRedirect("/de/haendler");
  const hub = `/${locale}/haendler`;
  if (portalMode() !== "active" || !portalProvider()) return googleRedirect(hub);
  const code = new URL(request.url).searchParams.get("code");
  if (code) try {
    const supabase = await createClient();
    const current = await supabase.auth.getUser();
    if (current.data.user) return googleRedirect(hub);
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error && data.user) {
      const destination = await postLoginDestination(data.user.id, locale);
      return googleRedirect(destination.href === "/profil" ? hub : getPathname(destination));
    }
  } catch { /* Keine Provider-Daten oder Anmeldecodes ausgeben. */ }
  return googleRedirect(hub+"/zugang?fehler=1");
}
