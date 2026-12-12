import { hasLocale } from "next-intl";
import { getPathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { googleAuthEnabled, googleRedirect } from "@/lib/google-auth";
import { postLoginDestination } from "@/lib/post-login";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request, { params }: RouteContext<"/[locale]/anmelden/google/antwort">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return googleRedirect("/de/anmelden");
  const login = `/${locale}/anmelden`;
  if (!googleAuthEnabled()) return googleRedirect(login);
  const code = new URL(request.url).searchParams.get("code");
  if (!code) return googleRedirect(`${login}?google=fehler`);

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error && data.user) {
      const destination = await postLoginDestination(data.user.id, locale);
      return googleRedirect(getPathname(destination));
    }
  } catch {
    // OAuth-Fehler, Codes und Provider-Daten erscheinen nicht im Browser-Text.
  }
  return googleRedirect(`${login}?google=fehler`);
}
