import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { getMyProfile } from "@/lib/auth";
import { eventDay } from "@/lib/event-format";
import { getEvents } from "@/lib/events";
import { getMyDealerOverview } from "@/lib/dealer-demo";

export async function generateMetadata({ params }: PageProps<"/[locale]/haendler">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "DealerProfile" });
  return { title: t("hubTitle") };
}

/**
 * Einstieg für Händler, z. B. vom Knopf „Für Händler“ auf tracacon.de.
 * Händler landen direkt in ihrem Händlerprofil. Alle anderen sehen, was das Händlerprofil kann,
 * wie sie eines bekommen und auf welchen Messen noch Tische frei sind.
 */
export default async function DealerHubPage({ params }: PageProps<"/[locale]/haendler">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("DealerProfile");
  const me = await getMyProfile();
  if (me?.nickname && (await getMyDealerOverview(me)).events.length > 0) redirect({ href: "/profil", locale });
  const events = (await getEvents(false)).filter((e) => e.tables?.on_sale && e.tables.free > 0).slice(0, 5);

  return (
    <div className="mx-auto max-w-md space-y-5">
      <div className="space-y-2">
        <span className="kicker">🏪 {t("badge")}</span>
        <h1 className="text-3xl font-bold">{t("hubTitle")}</h1>
        <p className="text-cream/85">{t("hubIntro")}</p>
      </div>

      <ul className="card space-y-2 text-[15px]">
        {(["hubPoint1", "hubPoint2", "hubPoint3", "hubPoint4"] as const).map((k) => (
          <li key={k} className="flex gap-2"><span aria-hidden>✅</span><span>{t(k)}</span></li>
        ))}
      </ul>

      {me?.nickname ? (
        <p className="card border-sun bg-sun/10 text-sm">{t("hubNotDealer")}</p>
      ) : (
        <section className="card space-y-3">
          <p className="font-semibold">{t("hubLogin")}</p>
          <div className="flex flex-wrap gap-2">
            {/* Kein Vorabladen: /weiter merkt sich das Ziel in einem Cookie */}
            <a href={`/${locale}/weiter/haendler`} className="btn-primary flex-1">{t("hubLoginButton")}</a>
            <Link href="/registrieren" className="btn-ghost flex-1">{t("hubRegister")}</Link>
          </div>
          <p className="hint mt-0">{t("hubLoginHint")}</p>
        </section>
      )}

      {events.length > 0 && (
        <section className="space-y-3">
          <div>
            <span className="kicker">{t("bookKicker")}</span>
            <h2 className="text-xl font-bold">{t("hubBookTitle")}</h2>
          </div>
          <ul className="space-y-2">
            {events.map((e) => (
              <li key={e.id} className="card flex flex-wrap items-center gap-3">
                <span className="min-w-0 flex-1 basis-40">
                  <span className="block truncate font-semibold">{e.name}</span>
                  <span className="block text-xs text-cream/60">
                    {[eventDay(e, locale), e.city, e.tables ? t("tablesFree", { count: e.tables.free }) : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <Link href={`/termine/${e.id}#haendler`} className="btn-primary">{t("book")}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
