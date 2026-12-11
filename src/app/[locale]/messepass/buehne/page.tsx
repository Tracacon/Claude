import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { StageScreen } from "@/components/event-pass/stage-screen";
import { publicDraw } from "@/lib/event-pass/data";

export default async function DrawStage() {
  await connection();
  const t = await getTranslations("EventPass");
  const initial = await publicDraw().then(
    draw => ({ draw, offline: false }),
    () => ({ draw: null, offline: true }),
  );
  return <StageScreen initial={initial.draw} initialOffline={initial.offline} copy={{
    idle: t("stageIdle"), brand: t("stageBrand"), offline: t("stageOffline"), ticket: t("ticket"),
  }} />;
}
