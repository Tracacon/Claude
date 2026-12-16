"use client";

import { useTranslations } from "next-intl";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { CommunityActionDialog } from "@/components/community-action-dialog";
import { FormError } from "@/components/form-error";
import { MoreIcon } from "@/components/icons";
import { reportContent, type SimpleState } from "@/lib/actions/listings";
import { REPORT_REASONS } from "@/lib/marketplace";

/** Optionen auf einem fremden Profil: Link kopieren oder das Profil melden. */
export function ProfileMoreMenu({ profileId, canReport }: { profileId: string; canReport: boolean }) {
  const t = useTranslations("Feed");
  return (
    <CommunityActionDialog title={t("more")} closeLabel={t("close")} trigger={<MoreIcon aria-hidden className="size-5" />}>
      <ProfileActions profileId={profileId} canReport={canReport} />
    </CommunityActionDialog>
  );
}

function ProfileActions({ profileId, canReport }: { profileId: string; canReport: boolean }) {
  const t = useTranslations("Feed");
  const tL = useTranslations("Listing");
  const tA = useTranslations("CommunityActions");
  const tReason = useTranslations("ReportReason");
  const [report, setReport] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyPending, setCopyPending] = useState(false);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const [state, action, pending] = useActionState<SimpleState, FormData>(reportContent, {});
  const copy = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const reasonId = useId();
  const detailsId = useId();

  useEffect(() => {
    if (report) heading.current?.focus({ preventScroll: true });
    else copy.current?.focus({ preventScroll: true });
  }, [report]);

  async function copyLink() {
    // Teilen ohne Suchparameter oder Sprungmarke.
    const { origin, pathname } = window.location;
    const url = origin + pathname;
    setCopyPending(true);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setFallbackUrl(null);
    } catch {
      setCopied(false);
      setFallbackUrl(url);
    } finally {
      setCopyPending(false);
    }
  }

  if (!report) return (
    <div className="grid gap-2">
      <button ref={copy} type="button" className="btn-ghost min-h-11 w-full" disabled={copyPending} onClick={() => void copyLink()}>{t("copyLink")}</button>
      {copied && <p role="status" className="text-center text-sm font-semibold text-ok">{tA("copied")}</p>}
      {fallbackUrl && (
        <label className="block space-y-1">
          <span role="status" className="label">{tA("copyFallback")}</span>
          <input readOnly value={fallbackUrl} onFocus={(event) => event.currentTarget.select()} className="input" />
        </label>
      )}
      {canReport && (
        <button type="button" className="min-h-11 w-full rounded-xl border border-line px-3 py-2.5 text-center text-sm font-semibold text-danger hover:bg-tint/10" onClick={() => setReport(true)}>
          {tL("reportProfile")}
        </button>
      )}
    </div>
  );

  return (
    <section className="space-y-3">
      <h3 ref={heading} tabIndex={-1} className="font-semibold">{tL("reportProfile")}</h3>
      {state.ok ? (
        <>
          <p role="status" className="font-semibold text-ok">{tL("reportSent")}</p>
          <form method="dialog"><button type="submit" className="btn-ghost min-h-11 w-full">{tA("done")}</button></form>
        </>
      ) : (
        <form action={action} className="space-y-3" noValidate>
          <input type="hidden" name="profileId" value={profileId} />
          <div>
            <label htmlFor={reasonId} className="label">{tL("reportReason")}</label>
            <select id={reasonId} name="reason" required defaultValue="" className="input">
              <option value="" disabled>{tL("choose")}</option>
              {REPORT_REASONS.map((r) => <option key={r} value={r}>{tReason(r)}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor={detailsId} className="label">{tL("reportDetails")}</label>
            <textarea id={detailsId} name="details" rows={3} maxLength={1000} className="input" />
          </div>
          <FormError code={state.error} />
          <button type="submit" className="btn-primary min-h-11 w-full" disabled={pending}>{tL("reportSend")}</button>
          <button type="button" className="btn-ghost min-h-11 w-full" onClick={() => setReport(false)} disabled={pending}>{tA("back")}</button>
        </form>
      )}
    </section>
  );
}
