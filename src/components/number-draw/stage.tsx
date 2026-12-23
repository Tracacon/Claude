"use client";

import { StageView, type StageCopy } from "@/components/event-pass/stage-screen";
import type { StageDisplayCopy } from "@/components/event-pass/stage-display";
import { activeDraw } from "@/lib/number-draw";
import { useDrawSetup } from "./store";

/** Beamerfenster: zeigt die gerade aufgerufene Nummer aus der Steuerung auf demselben Gerät */
export function NumberDrawStage({ copy, displayCopy }: { copy: StageCopy; displayCopy: StageDisplayCopy }) {
  const setup = useDrawSetup();
  const active = setup && activeDraw(setup);
  const prize = active && setup.prizes.find((p) => p.id === active.prizeId);
  return <StageView draw={active && prize ? { id: active.id, number: String(active.number), prize: prize.name } : null} copy={copy} displayCopy={displayCopy} />;
}
