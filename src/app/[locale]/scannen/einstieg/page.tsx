import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ScanModeLoader } from "@/components/scan/scan-mode-loader";
import { Link, redirect } from "@/i18n/navigation";
import { canUseScanner, getMyProfile } from "@/lib/auth";
import { FLYER_PRICE_DESTINATION, FLYER_PRICE_ROUTE } from "@/lib/event-pass/price-entry";
import { guestScansLeft } from "@/lib/guest-scan";

export async function generateMetadata({ params }: PageProps<"/[locale]/scannen/einstieg">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "GuestScan" });
  return { title: t("title"), robots: { index: false } };
}

/** Einstieg in den Preis-Check: ohne Konto 10 Gratis-Scans; sind sie nicht verfügbar, wie früher erst anmelden */
export default async function ScanEntry({ params }: PageProps<"/[locale]/scannen/einstieg">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [profile, t] = await Promise.all([getMyProfile(), getTranslations("Nav")]);
  if (profile?.nickname && canUseScanner(profile)) redirect({ href: FLYER_PRICE_DESTINATION, locale });

  const left = profile ? null : await guestScansLeft();
  if (left !== null) {
    return (
      <ScanModeLoader
        guest
        userId=""
        privateProfile={false}
        mode="price"
        startIntro
        binders={[]}
        binder={null}
        pocket={null}
        occupied={{}}
        left={left}
        learning={false}
        handHref="/marktplatz"
      />
    );
  }

  return (
    <section className="card mx-auto max-w-md space-y-5" aria-labelledby="price-entry-title">
      <header className="space-y-2">
        <h1 id="price-entry-title" className="normal-case">{t("scanEntryTitle")}</h1>
        <p className="text-sm text-cream/85">{t(profile?.nickname ? "scanEntryPaused" : "scanEntryIntro")}</p>
      </header>
      <div className="grid gap-3">
        {!profile?.nickname && (
          <a href={`/${locale}${FLYER_PRICE_ROUTE}?konto=login`} className="btn-primary min-h-11 w-full justify-center text-center">
            {t(profile ? "scanEntryWelcome" : "scanEntryLogin")}
          </a>
        )}
        <Link href="/marktplatz" className={`${profile?.nickname ? "btn-primary" : "btn-ghost"} min-h-11 w-full justify-center text-center`}>
          {t(profile ? "scanEntrySearchAccount" : "scanEntrySearch")}
        </Link>
      </div>
    </section>
  );
}
