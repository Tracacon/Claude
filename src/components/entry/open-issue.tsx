"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { storedAttempt, type IssueAttempt } from "@/lib/issue-retry";

/**
 * Ausgabe ohne klare Antwort: Der Platz kann schon angelegt sein. Sie bleibt offen (auch nach dem Neuladen),
 * bis das Personal sagt, ob es um dieselbe oder um die nächste Gruppe geht.
 */
export function useOpenIssue(key: string) {
  const [open, setOpen] = useState<IssueAttempt | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      try { setOpen(storedAttempt(sessionStorage.getItem(key))); } catch { /* Speicher gesperrt */ }
    }, 0);
    return () => clearTimeout(timer);
  }, [key]);
  /** Vor dem Senden merken, damit auch ein Neuladen mittendrin nichts verliert */
  const remember = useCallback((attempt: IssueAttempt) => {
    try { sessionStorage.setItem(key, JSON.stringify(attempt)); } catch { /* Speicher gesperrt */ }
  }, [key]);
  const forget = useCallback(() => {
    setOpen(null);
    try { sessionStorage.removeItem(key); } catch { /* Speicher gesperrt */ }
  }, [key]);
  return { open, setOpen, remember, forget };
}

export function OpenIssue({ attempt, pending, onRetry, onNew }: { attempt: IssueAttempt; pending: boolean; onRetry: () => void; onNew: () => void }) {
  const t = useTranslations("EntryWait");
  return (
    <div role="alert" className="space-y-2 rounded-lg border-2 border-brand p-2" data-testid="open-issue">
      <p className="text-sm font-bold">{t("openHint", { count: attempt.persons })}</p>
      <button type="button" className="btn-primary min-h-11 w-full px-2 text-sm leading-tight" disabled={pending} onClick={onRetry}>{t("openRetry")}</button>
      <button type="button" className="btn-ghost min-h-11 w-full px-2 text-sm leading-tight" disabled={pending} onClick={onNew}>{t("openNew")}</button>
      <p className="text-xs">{t("openNewHint")}</p>
    </div>
  );
}
