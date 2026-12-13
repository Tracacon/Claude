import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LabelCamera } from "@/components/labels/label-camera";
import { Link, redirect } from "@/i18n/navigation";
import { canUseStandTools, requireProfile } from "@/lib/auth";

export async function generateMetadata({ params }: PageProps<"/[locale]/haendler/verkauf">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Labels" });
  return { title: t("scanTitle"), robots: { index: false } };
}

/** Verkauf am Stand: Etikett scannen, danach abbuchen (Seite /e/<code>) */
export default async function SaleScanPage({ params }: PageProps<"/[locale]/haendler/verkauf">) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!canUseStandTools(await requireProfile())) redirect({ href: "/profil", locale });
  const t = await getTranslations("Labels");
  return (
    <div className="mx-auto max-w-md space-y-4">
      <Link href="/profil" className="text-sm underline">← {t("backToProfile")}</Link>
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">{t("scanTitle")}</h1>
        <p className="text-sm text-cream/85">{t("scanIntro")}</p>
      </header>
      <LabelCamera />
      <div className="flex flex-wrap gap-2">
        <Link href="/haendler/verkaeufe" className="btn-ghost flex-1 whitespace-nowrap">🧾 {t("toSales")}</Link>
        <Link href="/haendler/etiketten" className="btn-ghost flex-1 whitespace-nowrap">🏷️ {t("toLabels")}</Link>
      </div>
    </div>
  );
}
