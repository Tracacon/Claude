"use client";
import { readKasseState as kasseState } from "@/lib/team-state-client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { kasseCashOpen, kasseDeskAction, kasseSell } from "@/lib/actions/kasse";
import { saveMonitorSettings } from "@/lib/monitor-link";
import { publishDeskDisplay } from "@/lib/desk-handoff-display";
import { DeskWaitControl } from "./desk-wait-control";
import { TicketCheck } from "./ticket-check";
import { KasseAdmin } from "./kasse-admin";
import { deskNumber, entryNumbers, euro, ticketText, type KasseState, type KasseTicket } from "@/lib/kasse";
import type { KasseSold } from "@/lib/actions/kasse";

// Bargeld läuft über die offene Kasse (Kassenbericht), nicht durch die App. Gebucht wird nur Karte und PayPal.
type Method = "karte";

/** Was dieses Gerät zeigt: Ticketprüfung im Einlass, reines Kassensystem oder Tageskassen-Steuerung */
export type KasseMode = "entry" | "pos" | "control";

/**
 * Tageskasse, auf zwei Geräte getrennt:
 * - Kassensystem (pos): nur verkaufen. Ruft die Steuerung eine Nummer auf, steht hier von selbst „Kunde K12“.
 * - Steuerung (control): Kasse öffnen und schließen, Wartenummern ausgeben und aufrufen, Übersicht.
 * Nichts wird getippt; Preise rechnet die Datenbank.
 */
export function KasseDesk({ eventId, rehearsal, initial, mode, user, digitalWait = false }: { eventId: string; rehearsal: boolean; initial: KasseState; mode: KasseMode; user: string | null; digitalWait?: boolean }) {
  const t = useTranslations("Kasse");
  const locale = useLocale();
  const [state, setState] = useState(initial);
  const [digitalEnabled,setDigitalEnabled]=useState(digitalWait);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const method: Method = "karte";
  const [cashAsk, setCashAsk] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<KasseSold | null>(null);
  const [error, setError] = useState("");
  const [testTime, setTestTime] = useState(rehearsal ? "12:00" : "");
  const [issued, setIssued] = useState<number | null>(null);
  const [cashDone, setCashDone] = useState<number | null>(null);
  const [connected, setConnected] = useState(true);
  const [cart, setCart] = useState("");
  // Ist eine Nummer aufgerufen, verkauft das Kassensystem an sie. Wer „Ohne Nummer“ wählt oder schon ohne Nummer
  // Tickets in den Korb gelegt hat, bleibt bis zum Abschluss beim Direktverkauf.
  const [direct, setDirect] = useState(false);
  const latest = useRef(0);
  const [pending, start] = useTransition();
  const request = useRef<string | null>(null);
  const tier = state.tier?.key ?? "";
  const waiting = state.cashWaiting ?? 0;
  const saleNumber = state.directReady && (direct || state.next === null) ? 0 : state.next;
  const quote = JSON.stringify([saleNumber, tier, state.items]);
  const saleReady = connected && state.open && saleNumber !== null;
  const refresh = useCallback(async (at = testTime) => {
    const next = await kasseState({ event: eventId, rehearsal, at: rehearsal && at ? at : null });
    setConnected(!("error" in next));
    if (!("error" in next) && Date.parse(next.serverNow) >= latest.current) {
      latest.current = Date.parse(next.serverNow);
      setState(next);
    }
    return next;
  }, [eventId, rehearsal, testTime]);

  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) void refresh().catch(() => setConnected(false)); }, 2500);
    return () => clearInterval(id);
  }, [refresh]);

  const lines = cart === quote ? state.items.filter((i) => counts[i.key] > 0).map((i) => ({ ...i, qty: counts[i.key] })) : [];
  const total = lines.reduce((sum, l) => sum + l.cents * l.qty, 0);
  const persons = lines.reduce((sum, l) => sum + l.qty, 0);
  const ready = lines.length > 0 && saleReady && !pending;

  function change(key: string, delta: number) {
    setDone(null); setError(""); setConfirming(false); setCashAsk(false); setCashDone(null); request.current = null;
    if (saleNumber === 0) setDirect(true);
    setCart(quote);
    setCounts((c) => { const prev = cart === quote ? c : {}; return { ...prev, [key]: Math.max(0, Math.min(20, (prev[key] ?? 0) + delta)) }; });
  }
  function reset() { setCounts({}); setCashAsk(false); setConfirming(false); request.current = null; setError(""); setDirect(false); }

  function chooseMode(number: boolean) { reset(); setDone(null); setDirect(!number); }

  function confirm() {
    if (!ready || saleNumber === null) return;
    const number = saleNumber;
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
        setDone(res.sale);
        setCounts({}); setConfirming(false); request.current = null; setError(""); setDirect(false);
        await refresh();
      } catch {
        setError("unavailable");
      }
    });
  }

  function cashOpen(number: number) {
    setError(""); setDone(null);
    start(async () => {
      try {
        const res = await kasseCashOpen({ event: eventId, rehearsal, number,persons:persons||undefined });
        if ("error" in res) setError(res.error);
        else { reset(); setCashDone(number); }
        await refresh();
      } catch {
        setError("unavailable");
      }
    });
  }

  function changeDesk(action: "open"|"close"|"issue"|"next"|"miss"|"paid_call"|"paid_admit"|"paid_defer"|"paid_recall", number: number | null = null) {
    setError("");
    if(action==="issue" && digitalEnabled){setError("digital_wait_required");return;}
    start(async () => {
      try {
        const key = `kasse.issue.${eventId}.${rehearsal}`;
        const token = action === "issue" ? sessionStorage.getItem(key) ?? crypto.randomUUID() : null;
        if (token) sessionStorage.setItem(key,token);
        const result = await kasseDeskAction({event:eventId,rehearsal,action,number,request:token});
        if ("error" in result) setError(result.error);
        else if (action === "issue") setIssued(result.number);
        else if(["open","close","next","miss"].includes(action)){publishDeskDisplay(eventId,rehearsal,null);saveMonitorSettings({deskNotice:null});}
        if (token && (!("error" in result) || result.error !== "unavailable")) sessionStorage.removeItem(key);
        await refresh();
      } catch {
        setError("unavailable");
      }
    });
  }

  const errorBox = <>
    {!connected && <p className="error">{t("errors.unavailable")}</p>}
    {error && <p className="error" role="alert">{t.has(`errors.${error}`) ? t(`errors.${error}`) : t("errors.unavailable")}</p>}
  </>;
  const canOpen = !pending && connected && (state.deskOpen || rehearsal || state.controlEnabled && state.pricesConfirmed);
  async function copyTicket(code:string) {
    try { await navigator.clipboard.writeText(code); } catch { setError("copyFailed"); }
  }
  const pauseLeft = state.entryPause?.until ? Math.max(1, Math.ceil((Date.parse(state.entryPause.until) - Date.parse(state.serverNow)) / 60000)) : null;
  const ticketList = (list: KasseTicket[], large: boolean) => <ul className={`grid gap-x-3 gap-y-1 ${large ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-4"}`} data-testid={large ? "kasse-tickets" : undefined}>
    {list.map((x) => <li key={x.code} className={x.admitted ? "line-through opacity-60" : ""}>
      <code className={`${large ? "text-xl" : ""} font-black tracking-wider select-all`}>{ticketText(x.code)}</code> <small className="block">{x.label}</small></li>)}
  </ul>;

  return <div className="space-y-4">
    {mode === "entry" && <>
      <TicketCheck event={eventId} rehearsal={rehearsal} entryOpen={state.entryOpen && connected} afterAdmit={refresh}/>
      <p className="text-sm">{t("figures", {issued:state.issued,called:state.called,paid:state.paid,admitted:state.admittedPersons})}</p>
    </>}
    {mode === "pos" && <>
      <section className="panel space-y-2 p-2.5 sm:p-3" aria-label={t("prices")} data-testid="kasse-controls">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-lg font-bold">{saleNumber ? `${t("customer")} ${deskNumber(saleNumber)}` : t("directMode")}</h2>
            <p className="text-xs">{state.tier?.label ?? t("noPrices")} · {state.berlinTime} · {t(state.deskOpen ? "deskOpen" : "deskClosed")}</p>
            {user && <p className="text-xs" data-testid="kasse-user">{t("signedInAs", { name: user })}</p>}
          </div>
        </div>
        {state.next !== null && <span className="sr-only" data-testid="kasse-next">{state.next}</span>}
        {errorBox}
        {state.entryPause && <p role="status" className="rounded-xl border-2 border-sun bg-sun/15 px-2 py-1 text-sm font-bold" data-testid="kasse-entry-pause">
          {pauseLeft ? t("entryPauseFor", { minutes: pauseLeft }) : t("entryPauseHold")} {t("entryPauseHint")}</p>}
        {state.entryClosed && <p role="status" className="rounded-xl border-2 border-danger bg-danger/15 px-2 py-1 text-sm font-bold">{t("entryClosedHint")}</p>}
        {!state.deskOpen && <p role="status" className="rounded-xl border-2 border-line px-2 py-1 text-sm font-bold" data-testid="kasse-pos-closed">{t("posClosed")}</p>}
        {!state.open && state.deskOpen && <p className="text-xs">{t(rehearsal ? "deskWaiting" : state.pricesConfirmed ? "closedHours" : "pricesUnconfirmed")}</p>}
        {state.next!==null && state.directReady && <div className="grid grid-cols-2 gap-1.5" role="group" aria-label={t("saleFor")}>
          {[false,true].map(number=><button type="button" key={String(number)} aria-pressed={direct!==number} disabled={pending}
            className={direct!==number ? "btn-primary min-h-11" : "btn-ghost min-h-11"} onClick={()=>chooseMode(number)}>
            {number ? `${t("customer")} ${deskNumber(state.next!)}` : t("withoutNumber")}</button>)}
        </div>}
        <ul className="grid gap-1">
          {state.items.map(i=><li key={i.key} className="flex items-stretch gap-1">
            <button type="button" disabled={!saleReady || pending} onClick={()=>change(i.key,1)} className="btn-ghost min-h-11 flex-1 justify-between px-2 text-left">
              <span className="font-bold">{i.label} <small className="block font-normal">{i.age}</small></span><strong>{euro(i.cents,locale)}</strong>
            </button>
            <button type="button" className="btn-ghost min-h-11 min-w-11 px-2" aria-label={t("less",{name:i.label})}
              disabled={!saleReady || pending || cart!==quote || !counts[i.key]} onClick={()=>change(i.key,-1)}>−</button>
            <span className="w-6 self-center text-center font-bold tabular-nums">{cart===quote ? counts[i.key] ?? 0 : 0}</span>
          </li>)}
        </ul>
        <div className="grid grid-cols-[1fr_auto_auto] items-center gap-1.5" role="group" aria-label={t("method")}>
          <div><strong className="text-xl tabular-nums">{euro(total,locale)}</strong><small className="block">{t("personCount",{persons})}</small></div>
          <p className="col-span-2 text-right text-sm font-bold" data-testid="kasse-method">{t("methodOnly")}</p>
        </div>
        {(!confirming || cart!==quote || saleNumber===null)
          ? <div className="flex gap-2">
            <button type="button" className="btn-primary min-h-11 flex-1 whitespace-nowrap px-2 py-1 text-sm leading-tight" disabled={!ready} onClick={()=>setConfirming(true)}>{t("confirm")}</button>
            <button type="button" className="btn-ghost min-h-11 whitespace-nowrap px-2 py-1 text-sm leading-tight" disabled={pending || !lines.length} onClick={reset}>{t("reset")}</button>
          </div>
          : <div className="space-y-1 rounded-xl border-2 border-brand p-2" role="alertdialog" aria-label={t("confirmTitle")}>
            <p className="text-sm font-bold">{t("bookingSummary",{persons,total:euro(total,locale),method:t(`methods.${method}`)})}</p>
            <div className="flex gap-2">
              <button type="button" className="btn-primary min-h-11 flex-1 whitespace-nowrap px-2 py-1 text-sm leading-tight" disabled={!ready} onClick={confirm}>{t(saleNumber===0 ? "confirmDirect" : "confirmYes",{number:saleNumber})}</button>
              <button type="button" className="btn-ghost min-h-11" disabled={pending} onClick={()=>setConfirming(false)}>{t("back")}</button>
            </div>
          </div>}
        <p className="text-xs text-cream/75" data-testid="kasse-cash-hint">{t("cashHint")}</p>
        {saleNumber !== null && saleNumber > 0 && (!cashAsk
          ? <button type="button" className="btn-ghost min-h-11 w-full" disabled={pending || !connected} onClick={() => { setCashAsk(true); setConfirming(false); }}>{t("cashOpen", { number: deskNumber(saleNumber) })}</button>
          : <div className="space-y-1 rounded-xl border-2 border-sun p-2" role="alertdialog" aria-label={t("cashOpenTitle")}>
            <p className="text-sm font-bold">{t("cashOpenAsk", { number: deskNumber(saleNumber) })}</p>
            <div className="flex gap-2">
              <button type="button" className="btn-primary min-h-11 flex-1" disabled={pending} onClick={() => cashOpen(saleNumber)}>{t("cashOpenYes")}</button>
              <button type="button" className="btn-ghost min-h-11" disabled={pending} onClick={() => setCashAsk(false)}>{t("back")}</button>
            </div>
          </div>)}
        {cashDone !== null && !done && <p className="rounded-xl border-2 border-ok bg-ok/15 px-2 py-1 text-sm font-bold" role="status" data-testid="kasse-cash-done">{t("cashOpenDone", { number: deskNumber(cashDone) })}</p>}
        {done && <div className="space-y-1 rounded-xl border-2 border-ok bg-ok/15 px-2 py-1 text-sm" role="status">
          {done.entryNumbers && <p className="rounded-lg bg-sun/25 px-2 py-1 text-base font-extrabold" data-testid="kasse-entry-numbers">
            {t("entryNumbersGive", { numbers: entryNumbers(done.entryNumbers.from, done.entryNumbers.to) })}</p>}
          {done.tickets?.length ? <>
            <strong>{t("ticketsToShow", { persons: done.tickets.length })}</strong>
            {ticketList(done.tickets, true)}
          </> : done.ticketCode ? <>
            <strong>{t("ticketToShow",{persons:done.persons})}</strong>
            <div className="flex flex-wrap items-center justify-between gap-x-2">
              <code className="break-all font-bold select-all">{done.ticketCode}</code>
              <button type="button" className="btn-ghost min-h-11" onClick={()=>void copyTicket(done.ticketCode!)}>{t("copyTicket")}</button>
            </div>
          </> : t("done",{number:done.number,total:euro(done.totalCents,locale)})}
        </div>}
      </section>

      <details className="card space-y-2">
        <summary className="cursor-pointer font-bold">{t("recent")}</summary>
        <p className="text-sm">{t("figures",{issued:state.issued,called:state.called,paid:state.paid,admitted:state.admittedPersons})}</p>
        {!state.recent.length && <p className="text-sm">{t("noneYet")}</p>}
        <ul className="grid gap-2">
          {state.recent.map(s=><li key={s.number} className={`border-b border-cream/20 pb-2 text-sm ${s.voided?"opacity-60":""}`}>
            <strong>{s.queueNumber===null ? `#${s.number}` : `${t("customer")} ${deskNumber(s.queueNumber)}`}</strong> · {euro(s.totalCents,locale)} · {t(`methods.${s.method}`)}
            {s.cashier && <span> · {t("soldBy", { name: s.cashier })}</span>}
            {s.admitted && s.queueNumber!==null && <span> · {t("admittedShort")}</span>}
            {s.voided && <span> · {t("voided")}</span>}
            {!s.voided && state.tickets?.[String(s.number)] ? ticketList(state.tickets[String(s.number)], false) : s.ticketCode && !s.voided && <div className="flex flex-wrap items-center gap-x-2">
              <code className="break-all select-all">{s.ticketCode}</code>
              <button type="button" className="btn-ghost min-h-11" onClick={()=>void copyTicket(s.ticketCode!)}>{t("copyTicket")}</button>
            </div>}
          </li>)}
        </ul>
        <p className="text-xs">{t("correctionHint")}</p>
      </details>
      {rehearsal && <details className="card space-y-2">
        <summary className="cursor-pointer font-bold">{t("deskOptions")}</summary>
        <label className="block text-sm">{t("testTime")}
          <input type="time" className="input mt-1" value={testTime} onChange={(e)=>{setTestTime(e.target.value);void refresh(e.target.value).catch(()=>setConnected(false));}}/>
        </label>
      </details>}
    </>}
    {mode === "control" && <>
      <section className="panel space-y-2 p-2.5 sm:p-3" aria-label={t("controlTitle")} data-testid="kasse-desk-control">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-lg font-bold">{t(state.deskOpen ? "deskOpen" : "deskClosed")}</h2>
            <p className="text-xs">{state.tier?.label ?? t("noPrices")} · {state.berlinTime}</p>
            {user && <p className="text-xs" data-testid="kasse-user">{t("signedInAs", { name: user })}</p>}
          </div>
          <button type="button" className={state.deskOpen ? "btn-ghost min-h-11" : "btn-primary min-h-11"} disabled={!canOpen}
            onClick={()=>changeDesk(state.deskOpen ? "close" : "open")}>{t(state.deskOpen ? "closeDesk" : "openDesk")}</button>
        </div>
        {errorBox}
        {state.next !== null && <p className="text-lg font-black" role="status" data-testid="kasse-called">{t("calledNow", { number: deskNumber(state.next) })}</p>}
        {!state.open && state.deskOpen && <p className="text-xs">{t(rehearsal ? "deskWaiting" : state.pricesConfirmed ? "closedHours" : "pricesUnconfirmed")}</p>}
        <div className="grid gap-1 border-t border-line pt-2">
          <p className="text-xs font-bold">{t("queueEmergency")}</p>
          <div className="flex flex-wrap gap-2">
            {!digitalEnabled&&<button type="button" className="btn-primary min-h-11 flex-1 px-2 py-1" disabled={pending || !connected} onClick={()=>changeDesk("issue")}>{t("issue")}</button>}
            <button type="button" className="btn-ghost min-h-11 flex-1 px-2 py-1" disabled={pending || !connected || !state.deskOpen || state.next!==null || (state.directReady && !waiting)} onClick={()=>changeDesk("next")}>{t("callNext")}</button>
            {state.next!==null && <button type="button" className="btn-ghost min-h-11 px-2 py-1" disabled={pending || !connected} onClick={()=>changeDesk("miss",state.next)}>{t("skip")}</button>}
          </div>
          {issued!==null && issued<=state.issued && <p className="text-xl font-black" role="status">{t("issued",{number:issued})}</p>}
          <p className="text-xs text-cream/75">{t(digitalEnabled?"queueDigitalOnly":"queueOnly")}</p>
        </div>
      </section>
      <DeskWaitControl event={eventId} rehearsal={rehearsal} enabled={digitalEnabled} onEnabledChange={setDigitalEnabled} admin={state.isAdmin} afterChange={()=>void refresh()} />

      <details className="card space-y-2">
        <summary className="cursor-pointer font-bold">{t("recent")}</summary>
        <p className="text-sm">{t("figures",{issued:state.issued,called:state.called,paid:state.paid,admitted:state.admittedPersons})}</p>
        {!state.recent.length && <p className="text-sm">{t("noneYet")}</p>}
        <ul className="grid gap-2">
          {state.recent.map(s=><li key={s.number} className={`border-b border-cream/20 pb-2 text-sm ${s.voided?"opacity-60":""}`}>
            <strong>{s.queueNumber===null ? `#${s.number}` : `${t("customer")} ${deskNumber(s.queueNumber)}`}</strong> · {euro(s.totalCents,locale)} · {t(`methods.${s.method}`)}
            {s.cashier && <span> · {t("soldBy", { name: s.cashier })}</span>}
            {s.admitted && s.queueNumber!==null && <span> · {t("admittedShort")}</span>}
            {s.voided && <span> · {t("voided")}</span>}
            {!s.voided && state.tickets?.[String(s.number)] ? ticketList(state.tickets[String(s.number)], false) : s.ticketCode && !s.voided && <div className="flex flex-wrap items-center gap-x-2">
              <code className="break-all select-all">{s.ticketCode}</code>
              <button type="button" className="btn-ghost min-h-11" onClick={()=>void copyTicket(s.ticketCode!)}>{t("copyTicket")}</button>
            </div>}
          </li>)}
        </ul>
        <p className="text-xs">{t("correctionHint")}</p>
      </details>
      <details className="card space-y-2">
        <summary className="cursor-pointer font-bold">{t("deskOptions")}</summary>
        {rehearsal && <label className="block text-sm">{t("testTime")}
          <input type="time" className="input mt-1" value={testTime} onChange={(e)=>{setTestTime(e.target.value);void refresh(e.target.value).catch(()=>setConnected(false));}}/>
        </label>}
        <p className="text-xs">{t("notOfficial")}</p>
        {state.isAdmin && <KasseAdmin event={eventId} rehearsal={rehearsal} controlEnabled={state.controlEnabled} afterChange={refresh}/>}
      </details>
    </>}
  </div>;
}
