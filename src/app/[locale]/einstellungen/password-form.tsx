"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { PasswordField } from "@/components/password-field";
import { setPassword, type FormState } from "@/lib/actions/profile";

export function PasswordForm() {
  const t = useTranslations("Profile");
  const [state, action, pending] = useActionState<FormState, FormData>(setPassword, {});

  return (
    <form action={action} className="card space-y-4" noValidate>
      <div>
        <h2 className="font-semibold">{t("passwordTitle")}</h2>
        <p className="text-sm text-cream/70">{t("passwordIntro")}</p>
      </div>
      <PasswordField id="new-password" label={t("newPassword")} autoComplete="new-password" error={state.errors?.password} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn-ghost" disabled={pending}>{t("savePassword")}</button>
        {state.ok && !pending && <span role="status" className="text-sm text-ok">{t("passwordSaved")}</span>}
      </div>
    </form>
  );
}
