import { AreaHeader } from "@/components/area-navigation";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LabelSheet } from "@/components/labels/label-sheet";
import { Link } from "@/i18n/navigation";
import { canUseStandTools, requireProfile } from "@/lib/auth";
import { StandToolsSoon } from "@/components/labels/tools-soon";
import { appOrigin, getLabelItems } from "@/lib/labels";

export async function generateMetadata({ params }: PageProps<"/[locale]/haendler/etiketten">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Labels" });
  return { title: t("labelsTitle"), robots: { index: false } };
}

/** Händler druckt Etiketten mit QR-Code für seine Inserate */
export default async function LabelsPage({ params }: PageProps<"/[locale]/haendler/etiketten">) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!canUseStandTools(await requireProfile())) return <StandToolsSoon />;
  const t = await getTranslations("Labels");
  const [items, origin] = await Promise.all([getLabelItems(), appOrigin()]);

  return (
    <div className="mx-auto max-w-2xl space-y-4 print:max-w-none print:space-y-0">
      <div className="space-y-1 print:hidden">
        <Link href="/profil" className="link inline-flex min-h-11 items-center gap-2 text-sm"><span aria-hidden>←</span>{t("backToProfile")}</Link>
        <AreaHeader eyebrow={t("badge")} title={t("labelsTitle")} intro={t("labelsIntro")} />
      </div>
      {items === null ? (
        <p className="card text-sm">{t("notDealer")}</p>
      ) : items.length === 0 ? (
        <div className="card space-y-3">
          <p>{t("noItems")}</p>
          <Link href="/marktplatz/neu" className="btn-primary">+ {t("newListing")}</Link>
        </div>
      ) : (
        <LabelSheet items={items} origin={origin} />
      )}
    </div>
  );
}
