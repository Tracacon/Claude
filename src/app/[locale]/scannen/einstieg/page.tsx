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
    <section className="card mx-auto max-w-md space-y-4">
      <h1 className="normal-case">{t("scanEntryTitle")}</h1>
      <p className="text-cream/80">{t(profile?.nickname ? "scanEntryPaused" : "scanEntryIntro")}</p>
      {!profile?.nickname && (
        <a href={`/${locale}${FLYER_PRICE_ROUTE}`} className="btn-primary">
          {t(profile ? "scanEntryWelcome" : "scanEntryLogin")}
        </a>
      )}
      <Link href="/suche" className="btn-ghost">{t("search")}</Link>
    </section>
  );
}
