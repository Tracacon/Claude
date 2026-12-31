"use client";

import { InlineIcon } from "@/components/area-icons";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { kasseResetRehearsal } from "@/lib/actions/kasse";

/** Nur in der Probe: Verkäufe, Wartenummern und Einlass wieder auf 0 setzen. Der Echtbetrieb hat diesen Knopf nicht. */
export function RehearsalReset({ event }: { event: string }) {
  const t = useTranslations("Kasse");
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState(false);
  const [pending, start] = useTransition();
  function reset() {
    setError(false);
    start(async () => {
      const result = await kasseResetRehearsal({ event }).catch(() => ({ error: "unavailable" }));
      if ("error" in result) return setError(true);
      // Angefangene Nummernausgaben dieser Probe vergessen, dann alles frisch laden
      sessionStorage.removeItem(`kasse.issue.${event}.true`);
      sessionStorage.removeItem(`tracacon.einlass.${event}.true.ausgabe`);
      window.location.reload();
    });
  }
  return <div className="mt-2">
    {!asking
      ? <button type="button" className="btn-ghost min-h-11" onClick={() => setAsking(true)}><InlineIcon name="undo" /> {t("resetPractice")}</button>
      : <div className="space-y-2 rounded-xl border-2 border-danger p-3" role="alertdialog" aria-label={t("resetPractice")}>
        <p className="text-sm font-bold">{t("resetPracticeText")}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-danger min-h-11" disabled={pending} onClick={reset}>{t("resetPracticeYes")}</button>
          <button type="button" className="btn-ghost min-h-11" disabled={pending} onClick={() => setAsking(false)}>{t("back")}</button>
        </div>
      </div>}
    {error && <p role="alert" className="error">{t("resetPracticeFailed")}</p>}
  </div>;
}
