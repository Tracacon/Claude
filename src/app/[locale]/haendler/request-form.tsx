"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { requestDealer, type DealerRequestState } from "@/lib/actions/dealer-accounts";

/** Mitglied: „Händler werden“ für eine Messe beantragen. Das Team gibt den Antrag frei. */
export function DealerRequestForm({ events, portal = false, shopName }: { events: { id: string; label: string }[]; portal?: boolean; shopName?: string }) {
  const t = useTranslations("DealerAccounts");
  const [state, action, pending] = useActionState<DealerRequestState, FormData>(requestDealer, {});
  if (state.ok) return <p role="status" className="rounded-xl border-2 border-brand bg-brand/10 p-3 text-sm font-semibold">{t(portal ? "reviewSent" : "requestSent")}</p>;
  return (
    <form action={action} className="space-y-3">
      <label className="block space-y-1 text-sm">
        <span className="font-semibold">{t("requestEvent")}</span>
        <select name="event" required className="input">
          {events.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
        </select>
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-semibold">{t("inviteName")}</span>
        <input name="name" required maxLength={60} defaultValue={shopName} className="input" placeholder={t("inviteNamePlaceholder")} />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-semibold">{t("requestNote")}</span>
        <textarea name="note" maxLength={300} rows={3} className="input" placeholder={t("requestNotePlaceholder")} />
      </label>
      <button className="btn-primary w-full" disabled={pending}>{pending ? t("requestSending") : t(portal ? "reviewButton" : "requestButton")}</button>
      {state.error && <p role="alert" className="error">{t(`requestError_${state.error}`)}</p>}
    </form>
  );
}
