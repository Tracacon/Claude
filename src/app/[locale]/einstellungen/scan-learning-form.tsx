"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { FormError } from "@/components/form-error";
import { updateScanLearning, type ScanLearningState } from "@/lib/actions/scan-learning";

/** Zustimmung „Scanner aus meinen Fotos lernen lassen“ (Migration 20261211190000), jederzeit widerrufbar */
export function ScanLearningForm({ allowed }: { allowed: boolean }) {
  const t = useTranslations("Settings");
  const [state, action, pending] = useActionState<ScanLearningState, FormData>(updateScanLearning, {});

  return (
    <form action={action} className="card space-y-4" onChange={(e) => e.currentTarget.requestSubmit()}>
      <h2 className="font-semibold">{t("scanLearning")}</h2>
      <label className="flex items-start gap-3">
        <input type="checkbox" name="scan_learning" defaultChecked={allowed} className="mt-1 size-5 accent-brand" />
        <span>
          <span className="block font-semibold">{t("scanLearningLabel")}</span>
          <span className="text-sm text-cream/70">{t("scanLearningText")}</span>
        </span>
      </label>
      {/* Jede Änderung wird sofort gespeichert */}
      <p role="status" aria-live="polite" className="min-h-5 text-sm">
        {pending ? <span className="text-cream/60">{t("savingNow")}</span> : state.ok ? <span className="text-ok">✓ {t("saved")}</span> : null}
      </p>
      <FormError code={state.error} />
    </form>
  );
}
