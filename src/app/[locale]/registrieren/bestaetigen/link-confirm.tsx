"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { Link } from "@/i18n/navigation";
import { confirmRegistrationLink } from "@/lib/actions/auth";

/**
 * Bestätigt beim Öffnen automatisch und leitet in die App weiter.
 * Bewusst erst im Browser (nicht beim Laden der Seite auf dem Server): Mail-Programme, die Links vorab prüfen,
 * verbrauchen so den Link nicht.
 */
export function LinkConfirm({ tokenHash }: { tokenHash: string }) {
  const t = useTranslations("Register");
  const [error, setError] = useState<string | null>(tokenHash ? null : "link_invalid");
  const [, start] = useTransition();
  const started = useRef(false);

  useEffect(() => {
    if (!tokenHash || started.current) return;
    started.current = true;
    start(async () => {
      try {
        const res = await confirmRegistrationLink(tokenHash);
        if (res?.error) setError(res.error);
      } catch (e) {
        // Weiterleitung nach erfolgreicher Bestätigung kommt als Fehler „NEXT_REDIRECT“ an: nicht abfangen
        if (e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_REDIRECT")) throw e;
        setError("link_invalid");
      }
    });
  }, [tokenHash]);

  return <div className="mx-auto max-w-md space-y-4">
    <h1 className="text-2xl font-bold">{t("linkTitle")}</h1>
    {!error
      ? <p className="card" role="status" data-testid="link-confirm-busy">{t("linkBusy")}</p>
      : <div className="card space-y-3" role="alert" data-testid="link-confirm-error">
          <p>{t(error === "rate_limited" ? "linkRateLimited" : "linkInvalid")}</p>
          <Link href="/anmelden" className="btn-primary w-full">{t("linkToLogin")}</Link>
          <Link href="/registrieren" className="link inline-flex min-h-11 items-center text-sm">{t("linkToRegister")}</Link>
        </div>}
  </div>;
}
