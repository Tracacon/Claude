import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LabelSheet } from "@/components/labels/label-sheet";
import { Link, redirect } from "@/i18n/navigation";
import { canUseStandTools, requireProfile } from "@/lib/auth";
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
  if (!canUseStandTools(await requireProfile())) redirect({ href: "/profil", locale });
  const t = await getTranslations("Labels");
  const [items, origin] = await Promise.all([getLabelItems(), appOrigin()]);

  return (
    <div className="mx-auto max-w-2xl space-y-4 print:max-w-none print:space-y-0">
      <div className="space-y-2 print:hidden">
        <Link href="/profil" className="text-sm underline">← {t("backToProfile")}</Link>
        <span className="kicker block w-fit">🏷️ {t("badge")}</span>
        <h1 className="text-2xl font-bold">{t("labelsTitle")}</h1>
        <p className="text-cream/85">{t("labelsIntro")}</p>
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
