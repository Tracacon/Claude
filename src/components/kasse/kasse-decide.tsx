"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { kasseAccessDecide, type KasseDecision } from "@/lib/actions/kasse-access";

/** In den Benachrichtigungen eines Admins: Zugang zur Tageskasse freigeben oder ablehnen */
export function KasseDecide({ id, status }: { id: string; status: string }) {
  const t = useTranslations("KasseAccess");
  const [done, setDone] = useState<KasseDecision | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  function decide(approve: boolean) {
    setError("");
    start(async () => {
      const res = await kasseAccessDecide({ id, approve });
      if ("error" in res) setError(res.error); else setDone(res);
    });
  }

  const shown = done?.status ?? status;
  if (shown !== "pending") return <p className="text-xs font-bold" data-testid="kasse-decided">
    {done?.already && <span className="block text-cream/75">{t("already")}</span>}
    {shown === "approved" ? done?.code ? t("approvedWith", { code: done.code }) : t("statusApproved")
      : shown === "denied" ? t("statusDenied") : shown === "unlocked" ? t("statusUnlocked") : t("statusExpired")}
  </p>;
  return <div className="flex shrink-0 flex-col gap-1">
    <div className="flex gap-2">
      <button type="button" className="btn-primary px-3 py-1.5" disabled={pending} onClick={() => decide(true)}>{t("approve")}</button>
      <button type="button" className="btn-ghost px-3 py-1.5" disabled={pending} onClick={() => decide(false)}>{t("deny")}</button>
    </div>
    {error && <p role="alert" className="text-xs text-danger">{t.has(`errors.${error}`) ? t(`errors.${error}`, { left: 0 }) : t("errors.unavailable")}</p>}
  </div>;
}
