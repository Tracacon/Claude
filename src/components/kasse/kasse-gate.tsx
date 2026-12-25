"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { kasseAccessRequest, kasseAccessStatus, kasseAccessUnlock } from "@/lib/actions/kasse-access";
import type { KasseAccess } from "@/lib/kasse-access";

/**
 * Vor der echten Tageskasse: Zugang anfragen, auf die Freigabe eines Admins warten, Einmal-Passwort eingeben.
 * Die Probe braucht das nicht.
 */
export function KasseGate({ event, initial, practiceHref }: { event: string; initial: KasseAccess; practiceHref: string }) {
  const t = useTranslations("KasseAccess");
  const router = useRouter();
  const [access, setAccess] = useState(initial);
  const [code, setCode] = useState("");
  const [error, setError] = useState<{ code: string; left?: number } | null>(null);
  const [pending, start] = useTransition();

  // Während auf die Freigabe gewartet wird: alle 5 Sekunden nachsehen
  useEffect(() => {
    if (access.state !== "pending") return;
    const poll = setInterval(async () => {
      const res = await kasseAccessStatus(event).catch(() => null);
      if (res && !("error" in res)) setAccess(res);
    }, 5000);
    return () => clearInterval(poll);
  }, [access.state, event]);

  useEffect(() => {
    if (access.state === "unlocked" || access.state === "admin") router.refresh();
  }, [access.state, router]);

  function request() {
    setError(null);
    start(async () => {
      const res = await kasseAccessRequest(event);
      if ("error" in res) setError({ code: res.error }); else setAccess(res);
    });
  }

  function unlock(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const res = await kasseAccessUnlock({ event, code });
      if ("error" in res) {
        setError({ code: res.error, left: res.left });
        if (res.error !== "wrong") setAccess((await kasseAccessStatus(event).catch(() => null)) as KasseAccess ?? { state: "none" });
      } else setAccess(res);
    });
  }

  const errorText = error && (t.has(`errors.${error.code}`) ? t(`errors.${error.code}`, { left: error.left ?? 0 }) : t("errors.unavailable"));

  return <section className="card mx-auto max-w-lg space-y-3" data-testid="kasse-gate" data-state={access.state}>
    <h2 className="text-xl font-extrabold">{t("title")}</h2>
    <p className="text-sm">{t("intro")}</p>

    {(access.state === "none" || access.state === "denied") && <>
      {access.state === "denied" && <p role="status" className="rounded-xl border-2 border-danger bg-danger/10 px-3 py-2 text-sm font-bold">{t("denied")}</p>}
      <button type="button" className="btn-primary min-h-12 w-full" disabled={pending} onClick={request}>{t(access.state === "denied" ? "again" : "request")}</button>
    </>}

    {access.state === "pending" && <p role="status" className="rounded-xl border-2 border-sun bg-sun/15 px-3 py-2 font-bold">{t("waiting")}</p>}

    {access.state === "approved" && <form className="space-y-2" onSubmit={unlock}>
      <p role="status" className="rounded-xl border-2 border-ok bg-ok/10 px-3 py-2 text-sm font-bold">{t.rich("approved", { link: (c) => <Link className="link" href="/aktivitaet">{c}</Link> })}</p>
      <label className="block space-y-1">
        <span className="label">{t("code")}</span>
        <input className="input text-center text-3xl font-black tracking-[0.3em] tabular-nums" inputMode="numeric" autoComplete="one-time-code"
          maxLength={7} value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ""))} required />
      </label>
      <button type="submit" className="btn-primary min-h-12 w-full" disabled={pending || code.replace(/\s/g, "").length !== 6}>{t("unlock")}</button>
    </form>}

    {errorText && <p role="alert" className="error">{errorText}</p>}
    <p className="text-sm text-cream/75">{t.rich("practice", { link: (c) => <Link className="link" href={practiceHref}>{c}</Link> })}</p>
  </section>;
}
