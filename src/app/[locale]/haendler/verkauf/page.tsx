import { AreaHeader, AreaLinkGroup } from "@/components/area-navigation";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LabelCamera } from "@/components/labels/label-camera";
import { Link } from "@/i18n/navigation";
import { canUseStandTools, requireProfile } from "@/lib/auth";
import { StandToolsSoon } from "@/components/labels/tools-soon";

export async function generateMetadata({ params }: PageProps<"/[locale]/haendler/verkauf">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Labels" });
  return { title: t("scanTitle"), robots: { index: false } };
}

/** Verkauf am Stand: Etikett scannen, danach abbuchen (Seite /e/<code>) */
export default async function SaleScanPage({ params }: PageProps<"/[locale]/haendler/verkauf">) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!canUseStandTools(await requireProfile())) return <StandToolsSoon />;
  const t = await getTranslations("Labels");
  return (
    <div className="mx-auto max-w-md space-y-4">
      <Link href="/profil" className="link inline-flex min-h-11 items-center gap-2 text-sm"><span aria-hidden>←</span>{t("backToProfile")}</Link>
      <AreaHeader title={t("scanTitle")} intro={t("scanIntro")} />
      <LabelCamera />
      <AreaLinkGroup items={[
        { href: "/haendler/verkaeufe", icon: "stats", label: t("toSales") },
        { href: "/haendler/etiketten", icon: "ticket", label: t("toLabels") },
      ]} />
    </div>
  );
}
