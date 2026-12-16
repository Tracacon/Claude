import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { canUseScanner, getMyProfile } from "@/lib/auth";
import { FLYER_PRICE_DESTINATION, FLYER_PRICE_ROUTE } from "@/lib/event-pass/price-entry";

export default async function ScanEntry({ params }: PageProps<"/[locale]/scannen/einstieg">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [profile, t] = await Promise.all([getMyProfile(), getTranslations("Nav")]);
  if (profile?.nickname && canUseScanner(profile)) redirect({ href: FLYER_PRICE_DESTINATION, locale });

  return (
    <section className="card mx-auto max-w-md space-y-5" aria-labelledby="price-entry-title">
      <header className="space-y-2">
        <h1 id="price-entry-title" className="normal-case">{t("scanEntryTitle")}</h1>
        <p className="text-sm text-cream/85">{t(profile?.nickname ? "scanEntryPaused" : "scanEntryIntro")}</p>
      </header>
      <div className="grid gap-3">
        {!profile?.nickname && (
          <a href={`/${locale}${FLYER_PRICE_ROUTE}`} className="btn-primary min-h-11 w-full justify-center text-center">
            {t(profile ? "scanEntryWelcome" : "scanEntryLogin")}
          </a>
        )}
        <Link href="/suche" className={`${profile?.nickname ? "btn-primary" : "btn-ghost"} min-h-11 w-full justify-center text-center`}>
          {t(profile ? "scanEntrySearchAccount" : "scanEntrySearch")}
        </Link>
      </div>
    </section>
  );
}
