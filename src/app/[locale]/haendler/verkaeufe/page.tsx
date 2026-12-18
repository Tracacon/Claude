import { AreaHeader } from "@/components/area-navigation";
import { AreaIcon } from "@/components/area-icons";
import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { SaleRow } from "@/components/labels/sale-row";
import { Link } from "@/i18n/navigation";
import { canUseStandTools, requireProfile } from "@/lib/auth";
import { StandToolsSoon } from "@/components/labels/tools-soon";
import { getMySales } from "@/lib/labels";
import { groupSales } from "@/lib/labels-shared";

export async function generateMetadata({ params }: PageProps<"/[locale]/haendler/verkaeufe">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Labels" });
  return { title: t("salesTitle"), robots: { index: false } };
}

/** Eigene Verkaufsliste: was wurde wann abgebucht, je Messe bzw. Tag mit Summe */
export default async function SalesPage({ params }: PageProps<"/[locale]/haendler/verkaeufe">) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!canUseStandTools(await requireProfile())) return <StandToolsSoon />;
  const t = await getTranslations("Labels");
  const format = await getFormatter();
  const sales = await getMySales();
  const day = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "full", timeZone: "Europe/Berlin" });
  const groups = groupSales(sales, day);
  const money = (cents: number) => format.number(cents / 100, { style: "currency", currency: "EUR" });

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/profil" className="link inline-flex min-h-11 items-center gap-2 text-sm"><span aria-hidden>←</span>{t("backToProfile")}</Link>
      <AreaHeader eyebrow={t("badge")} title={t("salesTitle")} intro={t("salesIntro")}>
        <div className="flex flex-wrap gap-2">
          <Link href="/haendler/verkauf" className="btn-primary min-h-11 gap-2"><AreaIcon name="scan" />{t("scanTitle")}</Link>
          <Link href="/haendler/etiketten" className="btn-ghost min-h-11 gap-2"><AreaIcon name="ticket" />{t("toLabels")}</Link>
        </div>
      </AreaHeader>
      {groups.length === 0 ? (
        <p className="card text-cream/80">{t("salesEmpty")}</p>
      ) : (
        groups.map((g) => (
          <section key={g.key} className="card space-y-3 p-0 sm:p-0" aria-label={g.event ?? g.day}>
            <div className="flex flex-wrap items-end justify-between gap-2 px-4 pt-4">
              <div className="min-w-0">
                <h2 className="break-words text-xl font-bold">{g.event ?? g.day}</h2>
                <p className="text-sm text-cream/70">{t("groupCount", { count: g.count })}{g.open > 0 ? ` · ${t("groupOpen", { count: g.open })}` : ""}</p>
              </div>
              <p className="text-right">
                <span className="block text-xs text-cream/65">{t("total")}</span>
                <span className="font-display text-2xl font-black" data-testid="summe">{money(g.total)}</span>
              </p>
            </div>
            <ul className="divide-y-2 divide-ink/40 border-t-2 border-ink">
              {g.sales.map((s) => <SaleRow key={s.id} sale={s} />)}
            </ul>
          </section>
        ))
      )}
      <p className="hint">{t("disclaimer")}</p>
    </div>
  );
}
