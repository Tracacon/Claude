"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { createDealerInvite, type InviteState } from "@/lib/actions/dealer-accounts";

/** Team: Einladungslink für einen Händler erstellen und zum Kopieren anzeigen */
export function InviteForm({ eventId, origin, locale }: { eventId: string; origin: string; locale: string }) {
  const t = useTranslations("DealerAccounts");
  const [state, action, pending] = useActionState<InviteState, FormData>(createDealerInvite, {});
  const link = state.code ? `${origin}/${locale}/haendler/einladung/${state.code}` : null;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="event" value={eventId} />
      <label className="block space-y-1 text-sm">
        <span className="font-semibold">{t("inviteName")}</span>
        <input name="name" required maxLength={120} className="input" placeholder={t("inviteNamePlaceholder")} />
      </label>
      <button className="btn-ghost" disabled={pending}>{pending ? t("creating") : t("createInvite")}</button>
      {state.error && <p role="alert" className="error">{t(`inviteError_${state.error}`)}</p>}
      {link && (
        <div className="space-y-1 rounded-xl border-2 border-brand bg-brand/10 p-2 text-sm">
          <p className="font-semibold">{t("inviteCreated")}</p>
          <input readOnly value={link} className="input text-xs" onFocus={(e) => e.currentTarget.select()} aria-label={t("inviteLink")} />
          <button type="button" className="btn-ghost" onClick={() => navigator.clipboard?.writeText(link)}>{t("copy")}</button>
        </div>
      )}
    </form>
  );
}
