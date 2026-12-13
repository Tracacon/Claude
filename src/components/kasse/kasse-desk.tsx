"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { kasseDeskAction, kasseSell, kasseState } from "@/lib/actions/kasse";
import { KasseAdmin } from "./kasse-admin";
import { euro, type KasseState } from "@/lib/kasse";

type Method = "bar" | "karte";

/** Tageskasse: große Nummer, Preisknöpfe, Zahlart, Bestätigen. Nichts wird getippt; Preise rechnet die Datenbank. */
export function KasseDesk({ eventId, rehearsal, initial, desk }: { eventId: string; rehearsal: boolean; initial: KasseState; desk: boolean }) {
  const t = useTranslations("Kasse");
  const entryText = useTranslations("Entry");
  const locale = useLocale();
  const [state, setState] = useState(initial);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [method, setMethod] = useState<Method | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<{ number: number; totalCents: number } | null>(null);
  const [error, setError] = useState("");
  const [testTime, setTestTime] = useState(rehearsal ? "12:00" : "");
  const [issued, setIssued] = useState<number | null>(null);
  const [connected, setConnected] = useState(true);
  const [cart, setCart] = useState("");
  const [pending, start] = useTransition();
  const request = useRef<string | null>(null);
  const tier = state.tier?.key ?? "";
  const quote = JSON.stringify([state.next, tier, state.items]);
  const saleReady = connected && state.open && state.next !== null;
  const queueReady = (state.paidCallLimit ?? 0) > 0;
  const activeCalls = state.paidWaiting.filter(g => g.called).length;
  const displayFull = queueReady && activeCalls >= (state.paidCallLimit ?? 0);
  const entryLocked = !queueReady || !connected || pending || !state.entryOpen;

  const refresh = useCallback(async (at = testTime) => {
    const next = await kasseState({ event: eventId, rehearsal, at: rehearsal && at ? at : null });
    setConnected(!("error" in next));
    if (!("error" in next)) setState(previous => Date.parse(next.serverNow) < Date.parse(previous.serverNow) ? previous : next);
    return next;
  }, [eventId, rehearsal, testTime]);

  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) void refresh().catch(() => setConnected(false)); }, 2500);
    return () => clearInterval(id);
  }, [refresh]);

  const lines = cart === quote ? state.items.filter((i) => counts[i.key] > 0).map((i) => ({ ...i, qty: counts[i.key] })) : [];
  const total = lines.reduce((sum, l) => sum + l.cents * l.qty, 0);
  const persons = lines.reduce((sum, l) => sum + l.qty, 0);
  const ready = lines.length > 0 && method !== null && saleReady && !pending;

  function change(key: string, delta: number) {
    setDone(null); setError(""); setConfirming(false); request.current = null;
    setCart(quote);
    setCounts((c) => { const prev = cart === quote ? c : {}; return { ...prev, [key]: Math.max(0, Math.min(20, (prev[key] ?? 0) + delta)) }; });
  }
  function reset() { setCounts({}); setMethod(null); setConfirming(false); request.current = null; setError(""); }

  function confirm() {
    if (!method || !ready || state.next === null) return;
    const number = state.next;
    request.current ??= crypto.randomUUID();
    start(async () => {
      try {
        const res = await kasseSell({ event: eventId, rehearsal, request: request.current!, number, method, tier, at: rehearsal && testTime ? testTime : null,
          lines: lines.map((l) => ({ key: l.key, qty: l.qty, cents: l.cents })) });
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

  function changeDesk(action: "open"|"close"|"issue"|"next"|"miss"|"paid_call"|"paid_admit"|"paid_defer"|"paid_recall", number: number | null = null) {
    setError("");
    start(async () => {
      try {
        const key = `kasse.issue.${eventId}.${rehearsal}`;
        const token = action === "issue" ? sessionStorage.getItem(key) ?? crypto.randomUUID() : null;
        if (token) sessionStorage.setItem(key,token);
        const result = await kasseDeskAction({event:eventId,rehearsal,action,number,request:token});
        if ("error" in result) setError(result.error);
        else if (action === "issue") setIssued(result.number);
        if (token && (!("error" in result) || result.error !== "unavailable")) sessionStorage.removeItem(key);
        await refresh();
      } catch {
        setError("unavailable");
      }
    });
  }

  return <div className="space-y-4">
    <section className="card space-y-3">
      <h2 className="text-xl font-bold">{t("overview")}</h2>
      <p className="font-semibold">{t(state.deskOpen ? "deskOpen" : "deskClosed")} · {t(state.entryOpen ? "entryOpen" : "entryClosed")}</p>
      <p>{t("figures", {issued:state.issued,called:state.called,paid:state.paid,admitted:state.admittedPersons})}</p>
      {!connected && <p className="error">{t("errors.unavailable")}</p>}
      {error && <p className="error" role="alert">{t.has(`errors.${error}`) ? t(`errors.${error}`) : t("errors.unavailable")}</p>}
      {desk && <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-ghost min-h-11" disabled={pending || !connected || !state.deskOpen && !rehearsal && (!state.controlEnabled || !state.pricesConfirmed)} onClick={() => changeDesk(state.deskOpen ? "close" : "open")}>{t(state.deskOpen ? "closeDesk" : "openDesk")}</button>
        <button type="button" className="btn-primary min-h-11" disabled={pending || !connected} onClick={() => changeDesk("issue")}>{t("issue")}</button>
        <button type="button" className="btn-ghost min-h-11" disabled={pending || !connected || !state.deskOpen || state.next !== null} onClick={() => changeDesk("next")}>{t("callNext")}</button>
        {state.next !== null && <button type="button" className="btn-ghost min-h-11" disabled={pending || !connected} onClick={() => changeDesk("miss",state.next)}>{t("skip")}</button>}
      </div>}
      {issued !== null && <p className="text-2xl font-black" role="status">{t("issued", {number:issued})}</p>}
    </section>
    {!desk ? <section className="card space-y-3">
      <h2 className="text-xl font-bold">{t("paidAdmission")}</h2>
      <p className="text-sm">{t("wholeGroup")}</p>
      {!queueReady ? <p role="alert" className="error">{t("queueUpdate")}</p> :
        <p role="status" className="font-bold">{t("activeCalls",{count:activeCalls,limit:state.paidCallLimit!})}</p>}
      {displayFull && <p className="rounded-xl border-2 border-ink bg-sun p-3 text-ink">{t("errors.display_full")}</p>}
      {!state.paidWaiting.length && <p>{t("noPaidWaiting")}</p>}
      {state.paidWaiting.map(g => <div key={g.number} className="flex flex-wrap items-center justify-between gap-2 border-b border-cream/20 pb-3">
        <span className="font-semibold">{t("paidGroup",{number:g.number,persons:g.persons})}</span>
        <span className="text-sm font-bold">{t(g.called ? "calledGroup" : g.deferred ? "lateGroup" : "nextGroup")}</span>
        {g.called ? <>
          <button type="button" className="btn-primary min-h-11" disabled={entryLocked}
            onClick={() => changeDesk("paid_admit",g.number)}>{t("admitPaid")}</button>
          <button type="button" className="btn-ghost min-h-11" disabled={entryLocked}
            onClick={() => changeDesk("paid_defer",g.number)}>{t("deferPaid")}</button>
        </> : <button type="button" className="btn-ghost min-h-11" disabled={entryLocked || displayFull}
          onClick={() => changeDesk(g.deferred ? "paid_recall" : "paid_call",g.number)}>{t(g.deferred ? "recallPaid" : "callPaid")}</button>}
      </div>)}
    </section> : <>
    <section className="card space-y-1 text-center" aria-live="polite">
      <p className="kicker">{rehearsal ? t("practiceBadge") : t("liveBadge")} · {state.berlinTime} {t("clock")}</p>
      <p className="text-sm text-cream/75">{t("customer")}</p>
      <p className="text-7xl font-extrabold tabular-nums" data-testid="kasse-next">{state.next ?? "–"}</p>
      {state.tier ? <p className="font-bold">{t("tier", { name: state.tier.label })}
        {state.nextTier ? <span className="block text-sm font-normal text-cream/75">{t("nextTier", { name: state.nextTier.label, from: state.nextTier.from })}</span> : null}</p>
        : <p className="error">{t("noPrices")}</p>}
    </section>

    {rehearsal && <label className="block text-sm">{t("testTime")}
      <input type="time" className="input mt-1" value={testTime} onChange={(e) => { setTestTime(e.target.value); void refresh(e.target.value); }} />
    </label>}

    {!state.open && <p className="card border-danger">{t(rehearsal ? "deskWaiting" : state.pricesConfirmed ? "closedHours" : "pricesUnconfirmed")}</p>}
    {done && <p className="card border-ok bg-ok/15 font-bold" role="status">{t("done", { number: done.number, total: euro(done.totalCents, locale) })}</p>}

    <ul className="grid gap-2" aria-label={t("prices")}>
      {state.items.map((i) => <li key={i.key} className="flex items-stretch gap-2">
        <button type="button" disabled={!saleReady || pending} onClick={() => change(i.key, 1)}
          className="btn-primary min-h-16 flex-1 flex-col items-start text-left">
          <span className="text-lg font-bold">{i.label} · {euro(i.cents, locale)}</span>
          <span className="text-sm font-normal">{i.age}</span>
        </button>
        <div className="flex w-24 items-center justify-between rounded-2xl border-[3px] border-ink px-2" aria-label={`${i.label}`}>
          <button type="button" className="min-h-11 min-w-8 text-2xl" aria-label={t("less", { name: i.label })} disabled={!counts[i.key] || pending} onClick={() => change(i.key, -1)}>−</button>
          <span className="text-xl font-bold tabular-nums">{cart === quote ? counts[i.key] ?? 0 : 0}</span>
        </div>
      </li>)}
    </ul>

    <fieldset className="grid grid-cols-2 gap-2">
      <legend className="label">{t("method")}</legend>
      {(["bar", "karte"] as const).map((m) => <button key={m} type="button" aria-pressed={method === m} disabled={!saleReady || pending}
        className={method === m ? "btn-primary min-h-14" : "btn-ghost min-h-14"} onClick={() => { setMethod(m); setConfirming(false); request.current = null; }}>{t(`methods.${m}`)}</button>)}
    </fieldset>

    <section className="card space-y-3">
      <p className="text-3xl font-extrabold tabular-nums">{euro(total, locale)}</p>
      <p className="text-sm text-cream/75">{lines.length ? lines.map((l) => `${l.qty}× ${l.label}`).join(", ") : t("nothingChosen")}</p>
      {(!confirming || cart !== quote || state.next === null)
        ? <div className="flex gap-2">
          <button type="button" className="btn-primary min-h-14 flex-1" disabled={!ready} onClick={() => setConfirming(true)}>{t("confirm")}</button>
          <button type="button" className="btn-ghost min-h-14" disabled={pending || (!lines.length && !method)} onClick={reset}>{t("reset")}</button>
        </div>
        : <div className="space-y-2 rounded-2xl border-[3px] border-brand p-3" role="alertdialog" aria-label={t("confirmTitle")}>
          <p className="font-bold">{t("confirmText", { number: state.next, persons, total: euro(total, locale), method: t(`methods.${method ?? "bar"}`) })}</p>
          <p className="text-sm text-cream/75">{t("confirmHint")}</p>
          <div className="flex gap-2">
            <button type="button" className="btn-primary min-h-14 flex-1" disabled={!ready} onClick={confirm}>{t("confirmYes", { number: state.next })}</button>
            <button type="button" className="btn-ghost min-h-14" disabled={pending} onClick={() => setConfirming(false)}>{t("back")}</button>
          </div>
        </div>}
    </section>

    <section className="space-y-2">
      <h2 className="text-lg font-bold">{t("recent")}</h2>
      {!state.recent.length && <p className="text-sm text-cream/75">{t("noneYet")}</p>}
      <ul className="grid gap-1">
        {state.recent.map((s) => <li key={s.number} className={`card flex flex-wrap items-center gap-x-3 py-2 ${s.voided ? "opacity-60" : ""}`}>
          <span className="text-lg font-bold tabular-nums">{s.queueNumber === null ? `#${s.number}` : `${t("customer")} ${s.queueNumber}`}</span>
          {s.queueNumber !== null && <span className="text-xs text-cream/75">{t("receiptNo")} #{s.number}</span>}
          {s.admitted && s.queueNumber !== null && <span className="rounded-full bg-ok/20 px-2 text-xs font-bold">{entryText("admittedNumber",{number:s.queueNumber})}</span>}
          <span className={s.voided ? "line-through" : ""}>{euro(s.totalCents, locale)} · {t(`methods.${s.method}`)}</span>
          <span className="text-sm text-cream/75">{s.lines?.map((l) => `${l.qty}× ${l.label}`).join(", ")}</span>
          {s.voided && <span className="rounded-full bg-danger/30 px-2 text-xs font-bold">{t("voided")}</span>}
        </li>)}
      </ul>
      <p className="text-sm text-cream/75">{t("correctionHint")}</p>
    </section>

    <p className="text-xs text-cream/75">{t("notOfficial")}</p>
    {state.isAdmin && <KasseAdmin event={eventId} rehearsal={rehearsal} controlEnabled={state.controlEnabled} afterChange={refresh} />}
    </>}
  </div>;
}
