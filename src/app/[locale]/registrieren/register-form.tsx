"use client";

import { useTranslations } from "next-intl";
import { useActionState, type ReactNode } from "react";
import { BotCheck } from "@/components/bot-check";
import { CodeInput } from "@/components/code-input";
import { FormError } from "@/components/form-error";
import { Link } from "@/i18n/navigation";
import { confirmRegistration, register, resendRegistration, type RegisterState } from "@/lib/actions/auth";

/** Registrierung: erst alle Angaben, dann einmalig der Bestätigungscode aus der E-Mail. */
export function RegisterForm({ google, botKey }: { google?: ReactNode; botKey?: string | null }) {
  const t = useTranslations("Register");
  const tO = useTranslations("Onboarding");
  const [state, action, pending] = useActionState<RegisterState, FormData>(register, { step: "form" });
  const [confirmState, confirmAction, confirming] = useActionState<RegisterState, FormData>(confirmRegistration, { step: "code" });
  const [resendState, resendAction, resending] = useActionState<RegisterState, FormData>(resendRegistration, { step: "code" });

  if (state.step === "code") {
    return (
      <div className="mx-auto max-w-md space-y-4">
        <header className="space-y-2">
          <p className="text-sm font-semibold text-cream/75">{t("stepConfirm")}</p>
          <h1 className="text-2xl font-bold">{t("confirmTitle")}</h1>
        </header>
        <form action={confirmAction} className="card space-y-4" noValidate>
          <p className="text-sm text-cream/80" role="status">{t("codeSent", { email: state.email ?? "" })}</p>
          <input type="hidden" name="email" value={state.email} />
          <input type="hidden" name="nickname" value={state.nickname} />
          <CodeInput label={t("code")} error={confirmState.errors?.token ?? confirmState.errors?._form} />
          <button type="submit" className="btn-primary w-full" disabled={confirming}>
            {confirming ? t("confirming") : t("confirm")}
          </button>
        </form>
        <form action={resendAction} className="text-sm">
          <input type="hidden" name="email" value={state.email} />
          <input type="hidden" name="nickname" value={state.nickname} />
          <p className="text-cream/60">{t("noMail")}</p>
          <button type="submit" className="link inline-flex min-h-11 items-center" disabled={resending}>{t("resend")}</button>
          {resendState.resent && !resending && <span role="status" className="ml-2 text-ok">{t("resent")}</span>}
          <FormError code={resendState.errors?.token} />
          <BotCheck siteKey={botKey} attempt={resendState} />
        </form>
      </div>
    );
  }

  const v = state.values ?? {};
  const e = state.errors ?? {};
  return (
    <div className="mx-auto max-w-md space-y-4">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-cream/80">{t("intro")}</p>
        <p className="text-sm text-cream/75">{t("roleNote")}</p>
        <Link href="/" className="link inline-flex min-h-11 items-center text-sm">{t("continueGuest")}</Link>
      </header>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
        <span className="text-cream/80">{t("haveAccount")}</span>
        <Link href="/anmelden" className="link inline-flex min-h-11 items-center font-semibold">{t("toLoginShort")}</Link>
      </div>
      {google}
      <p className="text-sm font-semibold text-cream/80">{t("stepEmail")}</p>
      <form key={JSON.stringify(v)} action={action} className="card space-y-4" noValidate>
        <div>
          <label htmlFor="email" className="label">{t("email")}</label>
          <input id="email" name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} aria-invalid={e.email ? true : undefined} required defaultValue={v.email} className="input" />
          <FormError code={e.email} />
          {e.email === "email_taken" && (
            <p className="mt-1 text-sm">
              <Link href="/anmelden" className="link">{t("toLogin")}</Link>
              {" · "}
              <Link href="/passwort-vergessen" className="link">{t("toReset")}</Link>
            </p>
          )}
        </div>
        <div>
          <label htmlFor="nickname" className="label">{tO("nickname")}</label>
          <input
            id="nickname"
            name="nickname"
            required
            minLength={3}
            maxLength={24}
            autoComplete="nickname"
            autoCapitalize="none"
            defaultValue={v.nickname}
            aria-describedby="nickname-hint"
            aria-invalid={e.nickname ? true : undefined}
            className="input"
          />
          <p id="nickname-hint" className="hint">{tO("nicknameHint")}</p>
          <FormError code={e.nickname} />
        </div>
        <div>
          <label htmlFor="password" className="label">{tO("password")}</label>
          <input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} aria-describedby="pw-hint" aria-invalid={e.password ? true : undefined} className="input" />
          <p id="pw-hint" className="hint">{t("passwordHint")}</p>
          <FormError code={e.password} />
        </div>
        <div>
          <label htmlFor="password2" className="label">{tO("password2")}</label>
          <input id="password2" name="password2" type="password" autoComplete="new-password" aria-invalid={e.password2 ? true : undefined} required className="input" />
          <FormError code={e.password2} />
        </div>
        <div>
          <label className="flex items-start gap-3">
            <input type="checkbox" name="confirmAge" required className="mt-1 size-5 accent-brand" />
            <span>{tO("confirmAge")}</span>
          </label>
          <FormError code={e.confirmAge} />
        </div>
        <div>
          <label className="flex items-start gap-3">
            <input type="checkbox" name="acceptTerms" required className="mt-1 size-5 accent-brand" />
            <span>
              {tO.rich("acceptTerms", {
                rules: (chunks) => <Link href="/regeln" target="_blank" className="link">{chunks}</Link>,
                privacy: (chunks) => <Link href="/datenschutz" target="_blank" className="link">{chunks}</Link>,
              })}
            </span>
          </label>
          <FormError code={e.acceptTerms} />
        </div>
        <label className="flex items-start gap-3 border-t border-cream/15 pt-4">
          <input type="checkbox" name="showSignup" defaultChecked className="mt-1 size-5 accent-brand" />
          <span className="text-sm text-cream/85">{t("showSignup")}</span>
        </label>
        <BotCheck siteKey={botKey} attempt={state} />
        <FormError code={e._form} />
        <button type="submit" className="btn-primary w-full" disabled={pending}>
          {pending ? t("submitting") : t("submit")}
        </button>
      </form>
    </div>
  );
}
