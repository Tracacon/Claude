"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { FormError } from "@/components/form-error";
import { MoreIcon } from "@/components/icons";
import { reportContent, type SimpleState } from "@/lib/actions/listings";
import { REPORT_REASONS } from "@/lib/marketplace";

/** Drei Punkte auf einem fremden Profil (wie bei Instagram): Link kopieren, Profil melden */
export function ProfileMoreMenu({ profileId, canReport }: { profileId: string; canReport: boolean }) {
  const t = useTranslations("Feed");
  const tL = useTranslations("Listing");
  const tReason = useTranslations("ReportReason");
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"menu" | "report">("menu");
  const [state, action, pending] = useActionState<SimpleState, FormData>(reportContent, {});

  const close = () => {
    setOpen(false);
    setMode("menu");
  };
  const row = "flex w-full items-center justify-center border-b border-line px-4 py-3.5 text-center last:border-b-0 hover:bg-tint/5";

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={t("more")} className="rounded-full p-1.5 text-cream/80 hover:text-cream">
        <MoreIcon className="size-5" />
      </button>
      {open && (
        <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={t("more")}>
          <button type="button" aria-label={t("close")} className="absolute inset-0 bg-night/75" onClick={close} />
          <div className="relative w-full max-w-sm overflow-hidden rounded-t-3xl border-[3px] border-ink bg-night-2 pb-[env(safe-area-inset-bottom)] sm:rounded-3xl">
            {mode === "menu" && (
              <div>
                {canReport && (
                  <button type="button" className={`${row} font-semibold text-danger`} onClick={() => setMode("report")}>{tL("reportProfile")}</button>
                )}
                <button
                  type="button"
                  className={row}
                  onClick={() => {
                    void navigator.clipboard?.writeText(window.location.href.split("?")[0]);
                    close();
                  }}
                >
                  {t("copyLink")}
                </button>
                <button type="button" className={row} onClick={close}>{t("cancel")}</button>
              </div>
            )}
            {mode === "report" &&
              (state.ok ? (
                <div className="space-y-3 p-5 text-center">
                  <p role="status" className="font-semibold text-ok">{tL("reportSent")}</p>
                  <button type="button" className="btn-ghost w-full" onClick={close}>{t("close")}</button>
                </div>
              ) : (
                <form action={action} className="space-y-3 p-5" noValidate>
                  <h2 className="font-semibold">{tL("reportProfile")}</h2>
                  <input type="hidden" name="profileId" value={profileId} />
                  <div>
                    <label htmlFor="profile-report-reason" className="label">{tL("reportReason")}</label>
                    <select id="profile-report-reason" name="reason" required defaultValue="" className="input">
                      <option value="" disabled>{tL("choose")}</option>
                      {REPORT_REASONS.map((r) => <option key={r} value={r}>{tReason(r)}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="profile-report-details" className="label">{tL("reportDetails")}</label>
                    <textarea id="profile-report-details" name="details" rows={3} maxLength={1000} className="input" />
                  </div>
                  <FormError code={state.error} />
                  <div className="flex gap-2">
                    <button type="button" className="btn-ghost flex-1" onClick={close}>{t("cancel")}</button>
                    <button type="submit" className="btn-primary flex-1" disabled={pending}>{tL("reportSend")}</button>
                  </div>
                </form>
              ))}
          </div>
        </div>
      )}
    </>
  );
}
