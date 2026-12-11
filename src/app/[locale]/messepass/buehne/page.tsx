import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { StageScreen } from "@/components/event-pass/stage-screen";
import { passConfigured, publicDraw } from "@/lib/event-pass/data";

export default async function DrawStage() {
  await connection();
  if (!passConfigured()) notFound();
  const [t, locale] = await Promise.all([getTranslations("EventPass"), getLocale()]);
  const initial = await publicDraw().then(
    draw => ({ draw, offline: false }),
    () => ({ draw: null, offline: true }),
  );
  return <StageScreen initial={initial.draw} initialOffline={initial.offline} statusUrl={`/${locale}/messepass/buehne/status`} displayCopy={{
      find: t("stageFindScreen"), current: t("stageCurrentScreen"), hint: t("stageScreenHint"),
      unsupported: t("stageScreenUnsupported"), unavailable: t("stageFullscreenUnavailable"),
      screen: t("stageScreen"), main: t("stageMainScreen"), exitHint: t("stageExitHint"),
    }} copy={{
    idle: t("stageIdle"), brand: t("stageBrand"), offline: t("stageOffline"), ticket: t("ticket"),
  }} />;
}
