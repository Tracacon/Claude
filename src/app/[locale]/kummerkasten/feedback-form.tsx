"use client";

import { InlineIcon } from "@/components/area-icons";
import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { FormError } from "@/components/form-error";
import { submitFeedback, type FeedbackState } from "@/lib/actions/feedback";
import { FEEDBACK_KINDS } from "@/lib/feedback";

const ICONS = { idea: <InlineIcon name="idea" />, bug: <InlineIcon name="bug" />, other: <InlineIcon name="message" /> } as const;

/** Formular des Kummerkastens: Art wählen, ein paar Sätze schreiben, abschicken. */
export function FeedbackForm({ page }: { page: string | null }) {
  const t = useTranslations("Feedback");
  const [state, action, pending] = useActionState<FeedbackState, FormData>(submitFeedback, {});
  // Nach dem Abschicken "Danke" zeigen; "Noch etwas melden" bringt ein leeres Formular zurück
  const [dismissed, setDismissed] = useState<FeedbackState | null>(null);

  if (state.ok && dismissed !== state) {
    return (
      <div role="status" className="card space-y-3 text-center">
        <p className="text-3xl" aria-hidden>🙏</p>
        <p className="font-semibold">{t("thanksTitle")}</p>
        <p className="text-sm text-cream/70">{t("thanksText")}</p>
        <button type="button" className="btn-ghost" onClick={() => setDismissed(state)}>
          {t("again")}
        </button>
      </div>
    );
  }

  const values = state.ok ? undefined : state.values;
  return (
    <form action={action} className="card space-y-4" noValidate>
      {page && <input type="hidden" name="page" value={page} />}
      <fieldset className="space-y-2">
        <legend className="label">{t("kindLabel")}</legend>
        <div className="grid grid-cols-3 gap-2">
          {FEEDBACK_KINDS.map((k) => (
            <label
              key={k}
              className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-line px-2 py-3 text-center text-sm has-[:checked]:border-brand has-[:checked]:bg-brand/10 has-[:checked]:text-brand-ink"
            >
              <input type="radio" name="kind" value={k} required defaultChecked={values?.kind === k} className="sr-only" />
              <span aria-hidden className="text-2xl">{ICONS[k]}</span>
              <span className="font-semibold">{t(`kind.${k}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="space-y-1">
        <label htmlFor="feedback-body" className="label">{t("bodyLabel")}</label>
        <textarea
          id="feedback-body"
          name="body"
          rows={5}
          maxLength={2000}
          required
          defaultValue={values?.body}
          className="input"
          placeholder={t("bodyPlaceholder")}
        />
        <p className="hint">{t("bodyHint")}</p>
      </div>
      <FormError code={state.error} />
      <button type="submit" className="btn-primary w-full" disabled={pending}>
        {pending ? t("sending") : t("send")}
      </button>
    </form>
  );
}
