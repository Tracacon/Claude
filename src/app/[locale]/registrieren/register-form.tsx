"use client";

import { submitWithoutReset } from "@/lib/form-submit";
import { useTranslations } from "next-intl";
import { useActionState, useState, type ReactNode } from "react";
import { BotCheck } from "@/components/bot-check";
import { CodeInput } from "@/components/code-input";
import { DealerHint } from "@/components/dealer-entry";
import { FormError } from "@/components/form-error";
import { PasswordField } from "@/components/password-field";
import { Link } from "@/i18n/navigation";
import { confirmRegistration, register, resendRegistration, type RegisterState } from "@/lib/actions/auth";

/** Registrierung: erst alle Angaben, dann einmalig der Bestätigungscode aus der E-Mail. */
export function RegisterForm({ google, botKey, priceReturn = false }: { google?: ReactNode; botKey?: string | null; priceReturn?: boolean }) {
  const t = useTranslations("Register");
  const tO = useTranslations("Onboarding");
  // Kontrollierte Eingaben: React setzt unkontrollierte Formularfelder auch bei
  // einer regulär beantworteten, aber fehlgeschlagenen Server Action zurück.
  const [email, setEmail] = useState("");
  const [nickname, setNickname] = useState("");
  const [password, setPassword] = useState("");
  const [confirmAge, setConfirmAge] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [showSignup, setShowSignup] = useState(true);
  const [state, action, pending] = useActionState<RegisterState, FormData>(async (previous, formData) => {
    try {
      const next = await register(previous, formData);
      if (next?.step === "code") setPassword(""); // aus dem Speicher entfernen, sobald nicht mehr benötigt
      return next;
    } catch (error) {
      // Next verarbeitet seine eigenen Navigationen weiterhin selbst.
      if (error instanceof Error && "digest" in error && typeof error.digest === "string" && error.digest.startsWith("NEXT_")) throw error;
      return { step: "form", errors: { _form: "generic" } };
    }
  }, { step: "form" });
  const [confirmState, confirmAction, confirming] = useActionState<RegisterState, FormData>(async (previous, formData) => {
    try { return await confirmRegistration(previous, formData); }
    catch (error) {
      if (error instanceof Error && "digest" in error && typeof error.digest === "string" && error.digest.startsWith("NEXT_")) throw error;
      return { step: "code", errors: { token: "generic" } };
    }
  }, { step: "code" });
  const [resendState, resendAction, resending] = useActionState<RegisterState, FormData>(async (previous, formData) => {
    try { return await resendRegistration(previous, formData); }
    catch (error) {
      if (error instanceof Error && "digest" in error && typeof error.digest === "string" && error.digest.startsWith("NEXT_")) throw error;
      return { step: "code", errors: { token: "generic" } };
    }
  }, { step: "code" });

  if (state.step === "code") {
    return (
      <div className="mx-auto max-w-md space-y-4">
        <header className="space-y-2">
          <p className="text-sm font-semibold text-cream/75">{t("stepConfirm")}</p>
          <h1 className="text-2xl font-bold">{t("confirmTitle")}</h1>
        </header>
        <form action={confirmAction} onSubmit={(event) => submitWithoutReset(event, confirmAction)} className="card space-y-4" noValidate>
          <p className="text-sm text-cream/80" role="status">{t("codeSent", { email: state.email ?? "" })}</p>
          <input type="hidden" name="email" value={state.email} />
          <input type="hidden" name="nickname" value={state.nickname} />
          <CodeInput label={t("code")} error={confirmState.errors?.token ?? confirmState.errors?._form} />
          <button type="submit" className="btn-primary w-full" disabled={confirming}>
            {confirming ? t("confirming") : t("confirm")}
          </button>
        </form>
        <form action={resendAction} onSubmit={(event) => submitWithoutReset(event, resendAction)} className="text-sm">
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
        <Link href={priceReturn ? "/anmelden?weiter=preis" : "/anmelden"} className="link inline-flex min-h-11 items-center font-semibold">{t("toLoginShort")}</Link>
      </div>
      <DealerHint />
      {google}
      <p className="text-sm font-semibold text-cream/80">{t("stepEmail")}</p>
      <form action={action} onSubmit={(event) => submitWithoutReset(event, action)} className="card space-y-4" noValidate>
        {priceReturn && <input type="hidden" name="weiter" value="preis" />}
        <div>
          <label htmlFor="email" className="label">{t("email")}</label>
          <input id="email" name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} aria-invalid={e.email ? true : undefined} required value={email} onChange={(event) => setEmail(event.target.value)} className="input" />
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
            value={nickname}
            onChange={(event) => setNickname(event.target.value)}
            aria-describedby="nickname-hint"
            aria-invalid={e.nickname ? true : undefined}
            className="input"
          />
          <p id="nickname-hint" className="hint">{tO("nicknameHint")}</p>
          <FormError code={e.nickname} />
        </div>
        <PasswordField id="password" label={tO("password")} autoComplete="new-password" hint={t("passwordHint")} error={e.password} value={password} onChange={setPassword} />
        <div>
          <label className="flex items-start gap-3">
            <input type="checkbox" name="confirmAge" required checked={confirmAge} onChange={(event) => setConfirmAge(event.target.checked)} className="mt-1 size-5 accent-brand" />
            <span>{tO("confirmAge")}</span>
          </label>
          <FormError code={e.confirmAge} />
        </div>
        <div>
          <label className="flex items-start gap-3">
            <input type="checkbox" name="acceptTerms" required checked={acceptTerms} onChange={(event) => setAcceptTerms(event.target.checked)} className="mt-1 size-5 accent-brand" />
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
          <input type="checkbox" name="showSignup" checked={showSignup} onChange={(event) => setShowSignup(event.target.checked)} className="mt-1 size-5 accent-brand" />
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
