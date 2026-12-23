import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AreaHeader } from "@/components/area-navigation";
import { StageLaunch } from "@/components/event-pass/stage-launch";
import { NumberDrawControl } from "@/components/number-draw/control";
import { Link } from "@/i18n/navigation";
import { requireRole } from "@/lib/auth";

export async function generateMetadata({ params }: PageProps<"/[locale]/team/zufallsgenerator">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "NumberDraw" });
  return { title: t("title"), robots: { index: false } };
}

/** Team: Auslosung nach Nummern, ganz ohne App für die Gäste */
export default async function NumberDrawPage({ params }: PageProps<"/[locale]/team/zufallsgenerator">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole("team", "admin");
  const [t, stage, nav] = await Promise.all([getTranslations("NumberDraw"), getTranslations("EventPass"), getTranslations("Nav")]);
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link className="link inline-flex min-h-11 items-center gap-2 text-sm" href="/team"><span aria-hidden>←</span>{nav("teamTitle")}</Link>
      <AreaHeader eyebrow={t("eyebrow")} title={t("title")} intro={t("intro")}>
        <StageLaunch href={`/${locale}/team/zufallsgenerator/buehne`} label={stage("stageWindow")}
          fallback={stage("stageWindowFallback")} blocked={stage("stageWindowBlocked")} />
        <p className="mt-2 text-sm text-cream/75">{t("stageHint")}</p>
      </AreaHeader>
      <p className="text-sm text-cream/80">{t("deviceHint")}</p>
      <NumberDrawControl />
    </div>
  );
}
