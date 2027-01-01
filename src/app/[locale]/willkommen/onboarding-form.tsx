"use client";

import { submitWithoutReset } from "@/lib/form-submit";
import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { FormError } from "@/components/form-error";
import { PasswordField } from "@/components/password-field";
import { Link } from "@/i18n/navigation";
import { completeOnboarding, type FormState } from "@/lib/actions/profile";

export function OnboardingForm({ requirePassword = true }: { requirePassword?: boolean }) {
  const t = useTranslations("Onboarding");
  const [nickname, setNickname] = useState("");
  const [password, setPassword] = useState("");
  const [confirmAge, setConfirmAge] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(async (previous, formData) => {
    try {
      return await completeOnboarding(previous, formData);
    } catch (error) {
      if (error instanceof Error && "digest" in error && typeof error.digest === "string" && error.digest.startsWith("NEXT_")) throw error;
      return { errors: { _form: "generic" } };
    }
  }, {});

  return (
    <form action={action} onSubmit={(event) => submitWithoutReset(event, action)} className="card space-y-5" noValidate>
      <div>
        <label htmlFor="nickname" className="label">{t("nickname")}</label>
        <input
          id="nickname"
          name="nickname"
          required
          minLength={3}
          maxLength={24}
          autoComplete="nickname"
          autoCapitalize="none"
          value={nickname}
          onChange={(event) => setNickname(event.target.value)}
          aria-invalid={Boolean(state.errors?.nickname)}
          aria-describedby="nickname-hint nickname-error"
          className="input"
        />
        <p id="nickname-hint" className="hint">{t("nicknameHint")}</p>
        <FormError id="nickname-error" code={state.errors?.nickname} />
      </div>

      {requirePassword && <PasswordField id="password" label={t("password")} autoComplete="new-password" hint={t("passwordHint")} error={state.errors?.password} value={password} onChange={setPassword} />}

      <div>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="confirmAge" required checked={confirmAge} onChange={(event) => setConfirmAge(event.target.checked)} className="mt-1 size-5 accent-brand" />
          <span>{t("confirmAge")}</span>
        </label>
        <FormError code={state.errors?.confirmAge} />
      </div>

      <div>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="acceptTerms" required checked={acceptTerms} onChange={(event) => setAcceptTerms(event.target.checked)} className="mt-1 size-5 accent-brand" />
          <span>
            {t.rich("acceptTerms", {
              rules: (chunks) => <Link href="/regeln" target="_blank" className="link">{chunks}</Link>,
              privacy: (chunks) => <Link href="/datenschutz" target="_blank" className="link">{chunks}</Link>,
            })}
          </span>
        </label>
        <FormError code={state.errors?.acceptTerms} />
      </div>

      <FormError code={state.errors?._form} />
      <button type="submit" className="btn-primary w-full" disabled={pending}>
        {pending ? t("saving") : t("submit")}
      </button>
    </form>
  );
}
