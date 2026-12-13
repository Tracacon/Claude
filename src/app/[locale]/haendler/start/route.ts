import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { getMyProfile } from "@/lib/auth";
import { portalMode, portalProvider } from "@/lib/dealer-portal";
import { googleAuthOrigin, googleRedirect } from "@/lib/google-auth";
import { createClient } from "@/lib/supabase/server";

/** Festes Ziel für „Mein Händlerbereich“ auf der Homepage. Keine Benutzerdaten im Link. */
export async function GET(request: Request, { params }: RouteContext<"/[locale]/haendler/start">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales,locale)) return googleRedirect("/de/haendler");
  const hub = `/${locale}/haendler`;
  if (portalMode() !== "active") return googleRedirect(hub);
  if (request.headers.get("sec-purpose")?.includes("prefetch") || request.headers.get("purpose") === "prefetch")
    return new Response(null,{status:204});
  const me = await getMyProfile();
  if (me) return googleRedirect(me.nickname ? hub : `/${locale}/willkommen`);
  const provider = portalProvider();
  if (!provider) return googleRedirect(hub+"/zugang");
  try {
    const supabase = await createClient();
    const {data,error} = await supabase.auth.signInWithOAuth({
      provider, options: {redirectTo: googleAuthOrigin()+hub+"/antwort", skipBrowserRedirect:true},
    });
    if (!error && data.url) return googleRedirect(data.url);
  } catch { /* Bei Ausfall bleibt der persönliche Code erreichbar. */ }
  return googleRedirect(hub+"/zugang?fehler=1");
}
