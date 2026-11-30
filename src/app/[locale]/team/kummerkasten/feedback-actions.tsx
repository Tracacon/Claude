"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { FormError } from "@/components/form-error";
import { setFeedbackStatus, type FeedbackState } from "@/lib/actions/feedback";
import type { FeedbackStatus } from "@/lib/feedback";

/** Stand einer Einsendung ändern (angesehen, erledigt, wieder öffnen), optional mit interner Notiz. */
export function FeedbackActions({ id, status }: { id: string; status: FeedbackStatus }) {
  const t = useTranslations("Feedback");
  const [state, action, pending] = useActionState<FeedbackState, FormData>(setFeedbackStatus, {});

  return (
    <form action={action} className="space-y-2 border-t border-line pt-3" noValidate>
      <input type="hidden" name="feedbackId" value={id} />
      <label htmlFor={`note-${id}`} className="label">{t("noteLabel")}</label>
      <textarea id={`note-${id}`} name="note" rows={2} maxLength={1000} className="input" placeholder={t("notePlaceholder")} />
      <FormError code={state.error} />
      <div className="flex flex-wrap gap-2">
        {status === "new" && (
          <button type="submit" name="status" value="seen" className="btn-ghost" disabled={pending}>{t("markSeen")}</button>
        )}
        {status !== "done" ? (
          <button type="submit" name="status" value="done" className="btn-primary" disabled={pending}>{t("markDone")}</button>
        ) : (
          <button type="submit" name="status" value="seen" className="btn-ghost" disabled={pending}>{t("reopen")}</button>
        )}
      </div>
    </form>
  );
}
