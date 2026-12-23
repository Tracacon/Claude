"use client";

import { StageView, type StageCopy } from "@/components/event-pass/stage-screen";
import type { StageDisplayCopy } from "@/components/event-pass/stage-display";
import { useTranslations } from "next-intl";
import { activeDraw, DRAW_COLORS } from "@/lib/number-draw";
import { useDrawSetup } from "./store";

/** Beamerfenster: zeigt die gerade aufgerufene Nummer aus der Steuerung auf demselben Gerät */
export function NumberDrawStage({ copy, displayCopy }: { copy: StageCopy; displayCopy: StageDisplayCopy }) {
  const t = useTranslations("NumberDraw.colors");
  const setup = useDrawSetup();
  const active = setup && activeDraw(setup);
  const prize = active && setup.prizes.find((p) => p.id === active.prizeId);
  return <StageView draw={active && prize ? { id: active.id, number: String(active.number), prize: prize.name, color: { label: t(active.color), ...DRAW_COLORS[active.color] } } : null} copy={copy} displayCopy={displayCopy} />;
}
