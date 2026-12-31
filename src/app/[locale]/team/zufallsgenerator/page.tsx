import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import "@fontsource-variable/montserrat/wght-italic.css";
import "@/app/number-draw.css";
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
    <div className="mx-auto max-w-6xl space-y-4">
      <Link className="link inline-flex min-h-11 items-center gap-2 text-sm" href="/team"><span aria-hidden>←</span>{nav("teamTitle")}</Link>
      <header className="tc-number-control-header">
        <p className="tc-number-control-mark text-xs uppercase">{t("eyebrow")} · {t("headerLabel")}</p>
        <h1 className="my-2 text-3xl sm:text-4xl">{t("title")}</h1>
        <p className="mb-4 max-w-prose text-sm text-white/85">{t("intro")}</p>
        <StageLaunch href={`/${locale}/team/zufallsgenerator/buehne`} label={stage("stageWindow")}
          fallback={stage("stageWindowFallback")} blocked={stage("stageWindowBlocked")} />
        <p className="mt-2 text-sm text-white/80">{t("stageHint")}</p>
      </header>
      <p className="text-sm text-cream/80">{t("deviceHint")}</p>
      <NumberDrawControl />
    </div>
  );
}
