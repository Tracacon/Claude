"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { InstallSteps, detectInstallMode } from "@/components/install-banner";

type InstallEvent = Event & { prompt: () => Promise<void> };
type Mode = NonNullable<ReturnType<typeof detectInstallMode>> | "desktop" | "inside" | "android-installed" | "checking";
type RelatedApps = { getInstalledRelatedApps?: () => Promise<unknown[]> };

/**
 * Seite /app, Ziel der Knöpfe „App öffnen“ auf tracacon.de und der QR-Codes.
 * Zwischenlösung: Eine Internetseite kann die installierte App auf dem iPhone nicht selbst öffnen
 * (Apple öffnet Links immer in Safari). Deshalb sagt die Seite ehrlich, was zu tun ist:
 * installieren oder das Symbol antippen. „Im Browser weiter“ steht bewusst ganz unten.
 */
export function InstallGuide() {
  const t = useTranslations("Install");
  const [mode, setMode] = useState<Mode>("checking");
  const [deferred, setDeferred] = useState<InstallEvent | null>(null);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as InstallEvent);
      setMode("android");
    };
    const onInstalled = () => setMode("android-installed");
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    const timer = setTimeout(() => setMode((m) => (m === "checking" ? (standalone ? "inside" : detectInstallMode() ?? "desktop") : m)), 800);
    // Android/Chrome verrät, ob die App schon installiert ist (iPhone nicht)
    if (!standalone) {
      (navigator as RelatedApps).getInstalledRelatedApps?.()
        .then((apps) => { if (apps.length > 0) setMode("android-installed"); })
        .catch(() => undefined);
    }
    return () => {
      clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (mode === "checking") return <p className="text-sm text-cream/60">…</p>;
  if (mode === "inside") {
    return (
      <div className="space-y-4">
        <p className="card text-ok">{t("installed")}</p>
        <Link href="/" className="btn-primary w-full justify-center">{t("continue")}</Link>
      </div>
    );
  }
  const phone = mode === "ios" || mode === "android" || mode === "android-manual";
  return (
    <div className="space-y-6">
      {mode === "android-installed" && (
        <section className="card space-y-2 border-brand/50">
          <h2 className="font-display text-lg font-semibold">{t("installedTitle")}</h2>
          <p className="text-sm text-cream/85">{t("openFromIcon")}</p>
        </section>
      )}
      {phone && (
        <section className="card space-y-3 border-brand/50">
          <h2 className="font-display text-lg font-semibold">{t("yourDevice")}</h2>
          <InstallSteps mode={mode} onInstall={() => deferred?.prompt()} />
        </section>
      )}
      {mode === "ios" && (
        <section className="card space-y-2">
          <h2 className="font-semibold">{t("alreadyTitle")}</h2>
          <p className="text-sm text-cream/85">{t("alreadyIos")}</p>
        </section>
      )}
      {mode === "inapp" && (
        <section className="card space-y-2 border-brand/50">
          <h2 className="font-display text-lg font-semibold">{t("inAppTitle")}</h2>
          <p className="text-sm text-cream/85">{t("inApp")}</p>
        </section>
      )}
      {mode === "desktop" && <p className="card text-sm text-cream/80">{t("desktop")}</p>}
      <details className="card space-y-3" open={mode === "desktop"}>
        <summary className="cursor-pointer font-semibold">{t("otherDevices")}</summary>
        <h3 className="pt-2 font-semibold">iPhone / iPad</h3>
        <InstallSteps mode="ios" />
        <h3 className="pt-2 font-semibold">Android</h3>
        <InstallSteps mode="android-manual" />
        <h3 className="pt-2 font-semibold">{t("inAppTitle")}</h3>
        <p className="text-sm text-cream/85">{t("inApp")}</p>
      </details>
      <Link href="/" className="block text-center text-sm text-cream/60 underline">{t("continueBrowser")}</Link>
    </div>
  );
}
