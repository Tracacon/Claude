"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { sendTestPush, subscribePush, unsubscribePush } from "@/lib/actions/push";
import { VAPID_PUBLIC_KEY } from "@/lib/push-shared";

/** „Später“ auf der Startseite: so lange nicht mehr zeigen */
const HIDE_KEY = "tracacon-push-hint-hidden-until";
const HIDE_DAYS = 30;

type Status = "checking" | "unsupported" | "ios-install" | "denied" | "off" | "on";

function keyToBytes(base64url: string) {
  const b64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
function toB64url(buf: ArrayBuffer | null) {
  if (!buf) return "";
  return btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function currentSubscription() {
  const reg = await navigator.serviceWorker.getRegistration("/");
  return reg ? reg.pushManager.getSubscription() : null;
}

/**
 * Mitteilungen aufs Handy ein- und ausschalten.
 * dismissible: mit „Später“ für 30 Tage ausblenden (Startseite); in den Einstellungen bleibt alles erreichbar.
 * compact: kleiner Hinweis (z. B. auf der Aktivitätsseite), der nur erscheint, solange Mitteilungen aus sind.
 */
export function PushSettings({ available, compact = false, dismissible = false }: { available: boolean; compact?: boolean; dismissible?: boolean }) {
  const t = useTranslations("Push");
  const [status, setStatus] = useState<Status>("checking");
  const [hidden, setHidden] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
      let next: Status;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        next = ios && !standalone ? "ios-install" : "unsupported";
      } else if (Notification.permission === "denied") {
        next = "denied";
      } else {
        next = (await currentSubscription()) ? "on" : "off";
      }
      let until = 0;
      try {
        if (dismissible) until = Number(localStorage.getItem(HIDE_KEY) ?? 0);
      } catch {}
      if (cancelled) return;
      setHidden(Date.now() < until);
      setStatus(next);
    })().catch(() => !cancelled && setStatus("unsupported"));
    return () => {
      cancelled = true;
    };
  }, [dismissible]);

  function later() {
    try {
      localStorage.setItem(HIDE_KEY, String(Date.now() + HIDE_DAYS * 86400_000));
    } catch {}
    setHidden(true);
  }

  function enable() {
    setMessage(null);
    start(async () => {
      try {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setStatus(permission === "denied" ? "denied" : "off");
          return;
        }
        const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
        await navigator.serviceWorker.ready;
        const sub =
          (await reg.pushManager.getSubscription()) ??
          (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(VAPID_PUBLIC_KEY) }));
        const r = await subscribePush({ endpoint: sub.endpoint, p256dh: toB64url(sub.getKey("p256dh")), auth: toB64url(sub.getKey("auth")) });
        if (r.error) {
          setMessage(t("error"));
          return;
        }
        setStatus("on");
        setMessage(t("enabled"));
      } catch {
        setMessage(t("error"));
      }
    });
  }

  function disable() {
    setMessage(null);
    start(async () => {
      const sub = await currentSubscription();
      if (sub) {
        await unsubscribePush(sub.endpoint);
        await sub.unsubscribe().catch(() => undefined);
      }
      setStatus("off");
    });
  }

  function test() {
    setMessage(null);
    start(async () => {
      const r = await sendTestPush();
      setMessage(r.ok ? t("testSent") : t("error"));
    });
  }

  if (!available) return compact ? null : <p className="text-sm text-cream/70">{t("notReady")}</p>;
  if (compact && (status !== "off" || hidden)) return null;

  if (compact) {
    return (
      <div className="card flex flex-wrap items-center gap-x-2 gap-y-3 border-brand/40" data-testid="push-hint">
        <p className={`min-w-0 text-sm ${dismissible ? "basis-full" : "flex-1 basis-56"}`}>{t("hint")}</p>
        <button type="button" className="btn-primary" onClick={enable} disabled={pending}>{t("enable")}</button>
        {dismissible && <button type="button" className="min-h-11 min-w-11 text-sm font-bold text-cream/75 hover:text-cream" onClick={later}>{t("later")}</button>}
      </div>
    );
  }

  return (
    <div className="space-y-3" aria-live="polite">
      {status === "checking" && <p className="text-sm text-cream/60">…</p>}
      {status === "unsupported" && <p className="text-sm text-cream/70">{t("unsupported")}</p>}
      {status === "ios-install" && <p className="text-sm text-cream/70">{t("iosInstall")}</p>}
      {status === "denied" && <p className="text-sm text-cream/70">{t("denied")}</p>}
      {status === "off" && (
        <button type="button" className="btn-primary" onClick={enable} disabled={pending}>{t("enable")}</button>
      )}
      {status === "on" && (
        <div className="flex flex-wrap gap-2">
          <span className="self-center text-sm text-ok">✓ {t("on")}</span>
          <button type="button" className="btn-ghost" onClick={test} disabled={pending}>{t("testButton")}</button>
          <button type="button" className="btn-ghost" onClick={disable} disabled={pending}>{t("disable")}</button>
        </div>
      )}
      {message && <p role="status" className="text-sm text-cream/80">{message}</p>}
    </div>
  );
}
