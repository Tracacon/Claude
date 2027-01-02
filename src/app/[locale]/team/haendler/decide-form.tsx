"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { decideDealer, type DealerDecisionState } from "@/lib/actions/dealer-accounts";

export function Decide({ user, event, approve, label }: { user: string; event: string; approve: boolean; label: string }) {
  const t = useTranslations("DealerAccounts");
  const [state, action, pending] = useActionState<DealerDecisionState, FormData>(decideDealer, {});
  return (
    <form action={action} className="space-y-1">
      <input type="hidden" name="user" value={user} />
      <input type="hidden" name="event" value={event} />
      <input type="hidden" name="approve" value={approve ? "1" : "0"} />
      <button disabled={pending} className={`min-h-11 w-full ${approve ? "btn-primary" : "btn-ghost"}`}>{pending ? t("decisionSaving") : label}</button>
      {state.error && <p role="alert" className="error">{t(`decisionError_${state.error}`)}</p>}
      {state.ok && !pending && <p role="status" className="text-xs font-semibold">{t("decisionSaved")}</p>}
    </form>
  );
}
