"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { kasseSell, kasseState } from "@/lib/actions/kasse";
import { euro, type KasseState } from "@/lib/kasse";

type Method = "bar" | "karte";

/** Tageskasse: große Nummer, Preisknöpfe, Zahlart, Bestätigen. Nichts wird getippt; Preise rechnet die Datenbank. */
export function KasseDesk({ eventId, rehearsal, initial }: { eventId: string; rehearsal: boolean; initial: KasseState }) {
  const t = useTranslations("Kasse");
  const locale = useLocale();
  const [state, setState] = useState(initial);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [method, setMethod] = useState<Method | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<{ number: number; totalCents: number } | null>(null);
  const [error, setError] = useState("");
  const [testTime, setTestTime] = useState("");
  const [pending, start] = useTransition();
  const request = useRef<string | null>(null);
  const tier = state.tier?.key ?? "";

  const refresh = useCallback(async (at = testTime) => {
    const next = await kasseState({ event: eventId, rehearsal, at: rehearsal && at ? at : null });
    if (!("error" in next)) setState(next);
    return next;
  }, [eventId, rehearsal, testTime]);

  useEffect(() => {
    const id = setInterval(() => { void refresh(); }, 15000);
    return () => clearInterval(id);
  }, [refresh]);

  // Wechselt die Preisstufe, während etwas ausgewählt ist, wird die Auswahl verworfen: Kein Preis darf „mitwandern“.
  const lastTier = useRef(tier);
  useEffect(() => {
    if (lastTier.current !== tier) {
      lastTier.current = tier;
      setCounts({}); setConfirming(false); request.current = null;
      setError("tier");
    }
  }, [tier]);

  const lines = state.items.filter((i) => counts[i.key] > 0).map((i) => ({ ...i, qty: counts[i.key] }));
  const total = lines.reduce((sum, l) => sum + l.cents * l.qty, 0);
  const persons = lines.reduce((sum, l) => sum + l.qty, 0);
  const ready = lines.length > 0 && method !== null && state.open && !pending;

  function change(key: string, delta: number) {
    setDone(null); setError(""); setConfirming(false); request.current = null;
    setCounts((c) => ({ ...c, [key]: Math.max(0, Math.min(20, (c[key] ?? 0) + delta)) }));
  }
  function reset() { setCounts({}); setMethod(null); setConfirming(false); request.current = null; setError(""); }

  function confirm() {
    if (!method) return;
    request.current ??= crypto.randomUUID();
    start(async () => {
      try {
        const res = await kasseSell({ event: eventId, rehearsal, request: request.current!, number: state.next, method, tier, at: rehearsal && testTime ? testTime : null,
          lines: lines.map((l) => ({ key: l.key, qty: l.qty })) });
        if ("error" in res) {
          setError(res.error); setConfirming(false);
          if (res.error !== "unavailable") request.current = null;
          await refresh();
          if (res.error === "stale" || res.error === "tier_changed") setCounts({});
          return;
        }
        setDone({ number: res.sale.number, totalCents: res.sale.totalCents });
        setCounts({}); setMethod(null); setConfirming(false); request.current = null; setError("");
        await refresh();
      } catch {
        setError("unavailable");
      }
    });
  }

  return <div className="space-y-4">
    <section className="card space-y-1 text-center" aria-live="polite">
      <p className="kicker">{rehearsal ? t("practiceBadge") : t("liveBadge")} · {state.berlinTime} {t("clock")}</p>
      <p className="text-sm text-cream/75">{t("customer")}</p>
      <p className="text-7xl font-extrabold tabular-nums" data-testid="kasse-next">{state.next}</p>
      {state.tier ? <p className="font-bold">{t("tier", { name: state.tier.label })}
        {state.nextTier ? <span className="block text-sm font-normal text-cream/75">{t("nextTier", { name: state.nextTier.label, from: state.nextTier.from })}</span> : null}</p>
        : <p className="error">{t("noPrices")}</p>}
    </section>

    {rehearsal && <label className="block text-sm">{t("testTime")}
      <input type="time" className="input mt-1" value={testTime} onChange={(e) => { setTestTime(e.target.value); void refresh(e.target.value); }} />
    </label>}

    {!state.open && <p className="card border-danger">{t(state.pricesConfirmed ? "closedHours" : "pricesUnconfirmed")}</p>}
    {done && <p className="card border-ok bg-ok/15 font-bold" role="status">{t("done", { number: done.number, total: euro(done.totalCents, locale) })}</p>}
    {error && <p className="error" role="alert">{t(`errors.${error}`)}</p>}

    <ul className="grid gap-2" aria-label={t("prices")}>
      {state.items.map((i) => <li key={i.key} className="flex items-stretch gap-2">
        <button type="button" disabled={!state.open || pending} onClick={() => change(i.key, 1)}
          className="btn-primary min-h-16 flex-1 flex-col items-start text-left">
          <span className="text-lg font-bold">{i.label} · {euro(i.cents, locale)}</span>
          <span className="text-sm font-normal">{i.age}</span>
        </button>
        <div className="flex w-24 items-center justify-between rounded-2xl border-[3px] border-ink px-2" aria-label={`${i.label}`}>
          <button type="button" className="min-h-11 min-w-8 text-2xl" aria-label={t("less", { name: i.label })} disabled={!counts[i.key] || pending} onClick={() => change(i.key, -1)}>−</button>
          <span className="text-xl font-bold tabular-nums">{counts[i.key] ?? 0}</span>
        </div>
      </li>)}
    </ul>

    <fieldset className="grid grid-cols-2 gap-2">
      <legend className="label">{t("method")}</legend>
      {(["bar", "karte"] as const).map((m) => <button key={m} type="button" aria-pressed={method === m} disabled={!state.open || pending}
        className={method === m ? "btn-primary min-h-14" : "btn-ghost min-h-14"} onClick={() => { setMethod(m); setConfirming(false); request.current = null; }}>{t(`methods.${m}`)}</button>)}
    </fieldset>

    <section className="card space-y-3">
      <p className="text-3xl font-extrabold tabular-nums">{euro(total, locale)}</p>
      <p className="text-sm text-cream/75">{lines.length ? lines.map((l) => `${l.qty}× ${l.label}`).join(", ") : t("nothingChosen")}</p>
      {!confirming
        ? <div className="flex gap-2">
          <button type="button" className="btn-primary min-h-14 flex-1" disabled={!ready} onClick={() => setConfirming(true)}>{t("confirm")}</button>
          <button type="button" className="btn-ghost min-h-14" disabled={pending || (!lines.length && !method)} onClick={reset}>{t("reset")}</button>
        </div>
        : <div className="space-y-2 rounded-2xl border-[3px] border-brand p-3" role="alertdialog" aria-label={t("confirmTitle")}>
          <p className="font-bold">{t("confirmText", { number: state.next, persons, total: euro(total, locale), method: t(`methods.${method ?? "bar"}`) })}</p>
          <p className="text-sm text-cream/75">{t("confirmHint")}</p>
          <div className="flex gap-2">
            <button type="button" className="btn-primary min-h-14 flex-1" disabled={pending} onClick={confirm}>{t("confirmYes", { number: state.next })}</button>
            <button type="button" className="btn-ghost min-h-14" disabled={pending} onClick={() => setConfirming(false)}>{t("back")}</button>
          </div>
        </div>}
    </section>

    <section className="space-y-2">
      <h2 className="text-lg font-bold">{t("recent")}</h2>
      {!state.recent.length && <p className="text-sm text-cream/75">{t("noneYet")}</p>}
      <ul className="grid gap-1">
        {state.recent.map((s) => <li key={s.number} className={`card flex flex-wrap items-center gap-x-3 py-2 ${s.voided ? "opacity-60" : ""}`}>
          <span className="text-lg font-bold tabular-nums">#{s.number}</span>
          <span className={s.voided ? "line-through" : ""}>{euro(s.totalCents, locale)} · {t(`methods.${s.method}`)}</span>
          <span className="text-sm text-cream/75">{s.lines?.map((l) => `${l.qty}× ${l.label}`).join(", ")}</span>
          {s.voided && <span className="rounded-full bg-danger/30 px-2 text-xs font-bold">{t("voided")}</span>}
        </li>)}
      </ul>
      <p className="text-sm text-cream/75">{t("correctionHint")}</p>
    </section>

    <p className="text-xs text-cream/60">{t("notOfficial")}</p>
  </div>;
}
