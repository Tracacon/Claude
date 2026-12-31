"use client";

import { InlineIcon } from "@/components/area-icons";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { FormError } from "@/components/form-error";
import { updatePrivacy, type SocialState } from "@/lib/actions/social";

export function PrivacyForm({ visibility, approval }: { visibility: "public" | "followers"; approval: boolean }) {
  const t = useTranslations("Settings");
  const [state, action, pending] = useActionState<SocialState, FormData>(updatePrivacy, {});

  return (
    <form action={action} className="card space-y-4" onChange={(e) => e.currentTarget.requestSubmit()}>
      {/* Überschrift „Privatsphäre“ steht schon über der Seite */}
      <p className="text-sm text-cream/70">{t("privacyIntro")}</p>
      <fieldset className="space-y-2">
        <legend className="label">{t("whoSees")}</legend>
        <label className="flex items-start gap-3 rounded-xl border border-line p-3">
          <input type="radio" name="visibility" value="public" defaultChecked={visibility === "public"} className="mt-1 size-5 accent-brand" />
          <span>
            <span className="block font-semibold">{t("public")}</span>
            <span className="text-sm text-cream/70">{t("publicText")}</span>
          </span>
        </label>
        <label className="flex items-start gap-3 rounded-xl border border-line p-3">
          <input type="radio" name="visibility" value="followers" defaultChecked={visibility === "followers"} className="mt-1 size-5 accent-brand" />
          <span>
            <span className="block font-semibold"><InlineIcon name="lock" /> {t("followersOnly")}</span>
            <span className="text-sm text-cream/70">{t("followersOnlyText")}</span>
          </span>
        </label>
      </fieldset>
      <label className="flex items-start gap-3">
        <input type="checkbox" name="approval" defaultChecked={approval} className="switch mt-0.5" />
        <span>
          <span className="block font-semibold">{t("approval")}</span>
          <span className="text-sm text-cream/70">{t("approvalText")}</span>
        </span>
      </label>
      <p className="text-xs text-cream/60">{t("marketNote")}</p>
      {/* Jede Änderung wird sofort gespeichert */}
      <p role="status" aria-live="polite" className="min-h-5 text-sm">
        {pending ? <span className="text-cream/60">{t("savingNow")}</span> : state.ok ? <span className="text-ok">✓ {t("saved")}</span> : null}
      </p>
      <FormError code={state.error} />
    </form>
  );
}
