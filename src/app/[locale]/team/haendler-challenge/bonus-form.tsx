"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { saveDealerChallengeBonus, type ChallengeBonusState } from "@/lib/actions/dealer-challenge";

export function ChallengeBonusForm({ event, name, scans }: { event: string; name: string; scans: number }) {
  const t = useTranslations("DealerChallenge");
  const [state, action, pending] = useActionState<ChallengeBonusState, FormData>(saveDealerChallengeBonus, {});
  return (
    <form action={action} className="rounded-xl border border-line p-3">
      <input type="hidden" name="event" value={event} />
      <p className="mb-2 break-words font-semibold">{name}</p>
      <label className="block text-sm" htmlFor={`bonus-${event}`}>{t("bonusAmount")}</label>
      <div className="mt-1 flex flex-wrap items-end gap-2">
        <input id={`bonus-${event}`} name="scans" type="number" min={0} max={500} step={1} required
          defaultValue={state.amount ?? scans} className="input min-h-11 w-24" />
        <button type="submit" className="btn-primary min-h-11" disabled={pending}>{t(pending ? "bonusSaving" : "bonusSave")}</button>
      </div>
      {state.status === "ok" && <p role="status" className="mt-2 text-sm">{t("bonusSaved", { scans: state.amount ?? scans })}</p>}
      {state.status === "invalid" && <p role="alert" className="mt-2 text-sm">{t("bonusInvalid")}</p>}
      {state.status === "error" && <p role="alert" className="mt-2 text-sm">{t("bonusSaveError")}</p>}
    </form>
  );
}
