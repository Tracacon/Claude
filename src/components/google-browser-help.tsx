"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";

const subscribe = () => () => undefined;
function iosInstalled() {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios && (window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true);
}

/** A browser switch needs to start a fresh OAuth flow. Only a fixed return-intent link is shared. */
export function GoogleBrowserHelp({ blocked, failed, href }: { blocked: boolean; failed: boolean; href: string }) {
  const t = useTranslations("GoogleAuth");
  const installed = useSyncExternalStore(subscribe, iosInstalled, () => false);
  const input = useRef<HTMLInputElement>(null);
  const [copyState, setCopyState] = useState<"copied" | "manual" | null>(null);
  if (!blocked && !installed && !failed) return null;

  async function copy() {
    try {
      await navigator.clipboard.writeText(href);
      setCopyState("copied");
    } catch {
      input.current?.focus();
      input.current?.select();
      setCopyState("manual");
    }
  }

  return (
    <aside className="card space-y-3 text-sm" data-testid="google-browser-help">
      <p className="font-semibold">{t(blocked ? "browserTitle" : installed ? "pwaTitle" : "retryTitle")}</p>
      <p>{t(blocked ? "browserText" : installed ? "pwaText" : "retryText")}</p>
      <div className="grid gap-2">
        <input ref={input} readOnly value={href} aria-label={t("browserLink")} className="input min-w-0 text-sm" />
        <button type="button" className="btn btn-ghost min-h-11 w-full justify-center" onClick={copy}>{t("copyLink")}</button>
      </div>
      {copyState && <p role="status">{t(copyState)}</p>}
    </aside>
  );
}
