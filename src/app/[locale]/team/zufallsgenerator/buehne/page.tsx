import { getTranslations, setRequestLocale } from "next-intl/server";
import { NumberDrawStage } from "@/components/number-draw/stage";
import { requireRole } from "@/lib/auth";

export default async function NumberDrawStagePage({ params }: PageProps<"/[locale]/team/zufallsgenerator/buehne">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole("team", "admin");
  const [t, own] = await Promise.all([getTranslations("EventPass"), getTranslations("NumberDraw")]);
  return <NumberDrawStage displayCopy={{
    find: t("stageFindScreen"), current: t("stageCurrentScreen"), hint: t("stageScreenHint"),
    unsupported: t("stageScreenUnsupported"), unavailable: t("stageFullscreenUnavailable"),
    screen: t("stageScreen"), main: t("stageMainScreen"), exitHint: t("stageExitHint"),
  }} copy={{ idle: t("stageIdle"), brand: t("stageBrand"), offline: t("stageOffline"), ticket: own("stageNumber") }} />;
}
