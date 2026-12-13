"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { FormError } from "@/components/form-error";
import { updateWebsiteSignup, type PresenceState } from "@/lib/actions/presence";

export function WebsiteWelcomeForm({ allowed }: { allowed: boolean }) {
  const t = useTranslations("Settings");
  const [state, action, pending] = useActionState<PresenceState, FormData>(updateWebsiteSignup, {});

  return (
    <form action={action} className="card space-y-2" onChange={(event) => event.currentTarget.requestSubmit()}>
      <label className="flex items-start gap-3">
        <input type="checkbox" name="show_website_signup" defaultChecked={allowed} disabled={pending} className="mt-1 size-5 shrink-0 accent-brand" />
        <span>
          <span className="block font-semibold">{t("showWebsiteSignup")}</span>
          <span className="text-sm text-cream/70">{t("showWebsiteSignupText")}</span>
        </span>
      </label>
      <p role="status" aria-live="polite" className="text-sm">
        {pending ? <span className="text-cream/60">{t("savingNow")}</span> : state.ok ? <span className="text-ok">✓ {t("saved")}</span> : null}
      </p>
      <FormError code={state.error} />
    </form>
  );
}
