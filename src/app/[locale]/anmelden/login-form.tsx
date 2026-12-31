"use client";

import { useTranslations } from "next-intl";
import { useActionState, type ReactNode } from "react";
import { BotCheck } from "@/components/bot-check";
import { DealerHint } from "@/components/dealer-entry";
import { FormError } from "@/components/form-error";
import { PasswordField } from "@/components/password-field";
import { Link } from "@/i18n/navigation";
import { signInWithPassword, type PasswordLoginState } from "@/lib/actions/auth";

/** Klassische Anmeldung mit E-Mail und Passwort. */
export function LoginForm({ google, hint, guestSearch = false, priceReturn = false, botKey }: { botKey?: string | null; google?: ReactNode; hint?: string; guestSearch?: boolean; priceReturn?: boolean }) {
  const t = useTranslations("Login");
  const n = useTranslations("Nav");
  const [state, action, pending] = useActionState<PasswordLoginState, FormData>(signInWithPassword, {});

  return (
    <div className="mx-auto max-w-md space-y-4">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        {hint ? (
          <p role="status" className="card border-brand/50 bg-brand/10 text-sm">{hint}</p>
        ) : (
          <p className="text-sm text-cream/80">{t("intro")}</p>
        )}
      </header>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
        <span className="text-cream/80">{t("noAccount")}</span>
        <Link href={priceReturn ? "/registrieren?weiter=preis" : "/registrieren"} className="link inline-flex min-h-11 items-center font-semibold">{t("register")}</Link>
      </div>
      <DealerHint />
      <Link href="/" className="link inline-flex min-h-11 items-center text-sm">{t("continueGuest")}</Link>
      {google && (
        <div className="space-y-3">
          {google}
          <div className="flex items-center gap-3 text-sm text-cream/70">
            <span aria-hidden="true" className="h-px flex-1 bg-cream/20" />
            <span>{t("emailAlternative")}</span>
            <span aria-hidden="true" className="h-px flex-1 bg-cream/20" />
          </div>
        </div>
      )}
      <form action={action} className="card space-y-4" noValidate>
        {priceReturn && <input type="hidden" name="weiter" value="preis" />}
        <div>
          <label htmlFor="email" className="label">{t("email")}</label>
          <input
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={state.errors?.email ? true : undefined}
            required
            defaultValue={state.email}
            className="input"
          />
          <FormError code={state.errors?.email} />
        </div>
        <PasswordField
          id="password"
          label={t("password")}
          autoComplete="current-password"
          error={state.errors?.password}
          aside={<Link href="/passwort-vergessen" className="link inline-flex min-h-11 items-center text-sm">{t("forgot")}</Link>}
        />
        <BotCheck siteKey={botKey} attempt={state} />
        <FormError code={state.errors?._form} />
        <button type="submit" className="btn-primary w-full" disabled={pending}>
          {pending ? t("verifying") : t("submit")}
        </button>
        <p className="text-sm text-cream/75">{t("hint")}</p>
      </form>

      {guestSearch && <Link href="/marktplatz" className="link inline-flex min-h-11 items-center text-sm">{n("scanEntrySearch")}</Link>}
    </div>
  );
}
