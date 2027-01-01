"use client";
import { readKasseAccessStatus as kasseAccessStatus } from "@/lib/team-state-client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { kasseAccessLeave, kasseAccessRequest } from "@/lib/actions/kasse-access";
import type { KasseAccess } from "@/lib/kasse-access";

/**
 * Vor der echten Tageskasse: Zugang anfragen und warten, bis ein Admin in der Benachrichtigung bestätigt.
 * Dann öffnet sich die Tageskasse von selbst. Die Probe braucht das nicht.
 */
export function KasseGate({ event, initial, practiceHref }: { event: string; initial: KasseAccess; practiceHref: string }) {
  const t = useTranslations("KasseAccess");
  const router = useRouter();
  const [access, setAccess] = useState(initial);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  // Während auf die Bestätigung gewartet wird: alle 5 Sekunden nachsehen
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
    setError("");
    start(async () => {
      const res = await kasseAccessRequest(event);
      if ("error" in res) setError(res.error); else setAccess(res);
    });
  }

  const errorText = error && (t.has(`errors.${error}`) ? t(`errors.${error}`) : t("errors.unavailable"));

  return <section className="card mx-auto max-w-lg space-y-3" data-testid="kasse-gate" data-state={access.state}>
    <h2 className="text-xl font-extrabold">{t("title")}</h2>
    <p className="text-sm">{t("intro")}</p>
    {(access.state === "none" || access.state === "denied") && <>
      {access.state === "denied" && <p role="status" className="rounded-xl border-2 border-danger bg-danger/10 px-3 py-2 text-sm font-bold">{t("denied")}</p>}
      <button type="button" className="btn-primary min-h-12 w-full" disabled={pending} onClick={request}>{t(access.state === "denied" ? "again" : "request")}</button>
    </>}
    {access.state === "pending" && <p role="status" className="rounded-xl border-2 border-sun bg-sun/15 px-3 py-2 font-bold">{t("waiting")}</p>}
    {access.state === "unlocked" && <p role="status" className="rounded-xl border-2 border-ok bg-ok/10 px-3 py-2 font-bold">{t("opening")}</p>}
    {errorText && <p role="alert" className="error">{errorText}</p>}
    <p className="text-sm text-cream/75">{t.rich("practice", { link: (c) => <Link className="link" href={practiceHref}>{c}</Link> })}</p>
  </section>;
}

/** An der freigegebenen Tageskasse: Schicht beenden. Danach braucht es eine neue Anfrage. */
export function KasseLeave({ event }: { event: string }) {
  const t = useTranslations("KasseAccess");
  const router = useRouter();
  const [pending, start] = useTransition();
  return <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-night-2 px-3 py-1" data-testid="kasse-leave">
    <p className="text-sm font-semibold">{t("unlocked")}</p>
    <button type="button" className="btn-ghost min-h-11 px-3" disabled={pending}
      onClick={() => start(async () => { await kasseAccessLeave(event).catch(() => null); router.refresh(); })}>{t("leave")}</button>
  </div>;
}
