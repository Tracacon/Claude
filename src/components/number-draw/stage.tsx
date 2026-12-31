"use client";

import type { StageCopy } from "@/components/event-pass/stage-screen";
import { NumberDrawMonitor } from "./monitor";
import type { StageDisplayCopy } from "@/components/event-pass/stage-display";
import { useTranslations } from "next-intl";
import { activeDraw, DRAW_COLORS } from "@/lib/number-draw";
import { useDrawSetup } from "./store";

/** Beamerfenster: zeigt die gerade aufgerufene Nummer aus der Steuerung auf demselben Gerät */
export function NumberDrawStage({ copy, displayCopy }: { copy: StageCopy; displayCopy: StageDisplayCopy }) {
  const t = useTranslations("NumberDraw");
  const setup = useDrawSetup();
  const active = setup && activeDraw(setup);
  const prize = active && setup.prizes.find((p) => p.id === active.prizeId);
  const latest = setup?.draws.at(-1);
  const prior = setup?.draws.at(-2);
  const isRedraw = Boolean(active && latest?.id === active.id && prior?.status === "absent" && prior.prizeId === active.prizeId);
  return <NumberDrawMonitor isRedraw={isRedraw} latestDraw={latest ?? null} drawingLabel={t("drawingLabel")} headerLabel={t("headerLabel")} idleHint={t("idleHint")} stageLabel={t("stageLabel")} draw={active && prize ? { id: active.id, number: String(active.number), prize: prize.name, color: { label: t(`colors.${active.color}`), ...DRAW_COLORS[active.color] } } : null} copy={copy} displayCopy={displayCopy} />;
}
