import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { StageScreen } from "@/components/event-pass/stage-screen";
import { requireRole } from "@/lib/auth";
import { publicDraw } from "@/lib/event-pass/data";
import { TEST_PASS_PATH, testEventSlug } from "@/lib/event-pass/model";

export default async function PassRehearsalStage({ params }: { params: Promise<{ probe: string }> }) {
  await requireRole("team", "admin");
  const { probe } = await params;
  if (!testEventSlug(probe)) notFound();
  const [t, locale, initial] = await Promise.all([
    getTranslations("EventPass"), getLocale(),
    publicDraw(probe).then(draw => ({ draw, offline: false }), () => ({ draw: null, offline: true })),
  ]);
  return <StageScreen initial={initial.draw} initialOffline={initial.offline}
    statusUrl={`/${locale}${TEST_PASS_PATH}/${probe}/buehne/status`} displayCopy={{
      find: t("stageFindScreen"), current: t("stageCurrentScreen"), hint: t("stageScreenHint"),
      unsupported: t("stageScreenUnsupported"), unavailable: t("stageFullscreenUnavailable"),
      screen: t("stageScreen"), main: t("stageMainScreen"), exitHint: t("stageExitHint"),
    }} copy={{
      idle: t("stageIdle"), brand: t("probeTag"), offline: t("stageOffline"), ticket: t("ticket"),
    }} />;
}
