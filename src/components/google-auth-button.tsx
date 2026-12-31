import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { headers } from "next/headers";
import { googleAuthEnabled, googleAuthOrigin } from "@/lib/google-auth";
import { googleBrowserHandoffPath, isEmbeddedAuthBrowser } from "@/lib/google-browser";
import { hasPendingFlyerPriceCheck } from "@/lib/event-pass/price-entry";
import { GoogleBrowserHelp } from "./google-browser-help";

export async function GoogleAuthButton({ failed = false, entry = "login", priceReturn = false }: { failed?: boolean; entry?: "login" | "neu"; priceReturn?: boolean }) {
  if (!googleAuthEnabled()) return null;
  const [locale, t, requestHeaders, pendingPrice] = await Promise.all([getLocale(), getTranslations("GoogleAuth"), headers(), hasPendingFlyerPriceCheck()]);
  const blocked = isEmbeddedAuthBrowser(requestHeaders.get("user-agent"));
  const price = priceReturn || pendingPrice;
  let href: string;
  try { href = googleAuthOrigin() + googleBrowserHandoffPath(locale, entry, price); }
  catch { return null; } // Do not disable email sign-in if the OAuth origin is misconfigured.
  return (
    <div className="space-y-2">
      {failed && <p className="card text-sm" role="alert">{t("failed")}</p>}
      <p className="text-sm text-cream/75">
        {t.rich("notice", {
          privacy: (chunks) => <Link href="/datenschutz" target="_blank" rel="noopener noreferrer" className="link">{chunks}</Link>,
        })}
      </p>
      <GoogleBrowserHelp blocked={blocked} failed={failed} href={href} />
      {/* Known embedded browsers receive instructions instead of a Google authorization request. */}
      {!blocked && <a href={`/${locale}/anmelden/google${price ? "?weiter=preis" : ""}`} className="flex min-h-11 items-center justify-center gap-3 rounded border border-[#747775] bg-white px-3 font-medium text-[#1f1f1f] hover:bg-neutral-100">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48">
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z"/>
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.25 5.48-4.76 7.18l7.73 6C44.42 38.03 46.98 31.9 46.98 24.55Z"/>
          <path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a24 24 0 0 0 0 21.56l7.98-6.19Z"/>
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6C30.03 37.65 27.26 38.5 24 38.5c-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"/>
        </svg>
        {t("continue")}
      </a>}
    </div>
  );
}
