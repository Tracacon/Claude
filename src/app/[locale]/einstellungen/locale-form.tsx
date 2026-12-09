"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { FormError } from "@/components/form-error";
import { setAppLocale, type SimpleState } from "@/lib/actions/profile";

/** Sprache der App: wird sofort übernommen, ohne Speichern-Knopf */
export function LocaleForm({ locale }: { locale: string }) {
  const t = useTranslations("Profile");
  const [state, action, pending] = useActionState<SimpleState, FormData>(setAppLocale, {});
  return (
    <form action={action} className="card space-y-2" onChange={(e) => e.currentTarget.requestSubmit()}>
      <label htmlFor="app-locale" className="label">{t("locale")}</label>
      <select id="app-locale" name="locale" defaultValue={locale} className="input" disabled={pending}>
        <option value="de">Deutsch</option>
        <option value="en">English</option>
      </select>
      <FormError code={state.error} />
    </form>
  );
}
