"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { entryCommand } from "@/lib/actions/entry";
import { ENTRY_MAX_CALL, printTime, type EntryAction, type EntryState } from "@/lib/entry-state";
import { parkNumbers, parkSeconds, parkSteps } from "@/lib/park-monitor";
import { MonitorPanel } from "./monitor-panel";
import { ParkStage, useParkScene, type ParkSetup } from "./park-stage";
import { useEntryState } from "./use-entry-state";

const MINUTES = [5, 10, 15, 30, 60];
const CHANGES = [-10, -5, 5, 10, 30];

/** Steuerpult am Eingang: links der Monitor als Vorschau, rechts Einlass und Wartenummern. */
export function EntryConsole({ setup, initial, statusUrl, screenUrl, children }: {
  setup: ParkSetup; initial: EntryState | null; statusUrl: string; screenUrl: string; children?: ReactNode;
}) {
  const t = useTranslations("Entry");
  const park = useTranslations("Park");
  const { eventId, rehearsal } = setup;
  const live = useEntryState(initial, statusUrl);
  const { state, offline, time, accept } = live;
  const { scene, times, shift, jump } = useParkScene(setup, live);
  const [pending, start] = useTransition();
  const [duration, setDuration] = useState("15");
  const [first, setFirst] = useState<string | null>(null);
  const [releaseRevision, setReleaseRevision] = useState<number | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [batch, setBatch] = useState<string | null>(null);
  const [admit, setAdmit] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [lastMiss, setLastMiss] = useState<{ number: number; calledThrough: number } | null>(null);
  const [last, setLast] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<{ from: number; count: number; revision: number } | null>(null);
  const tokenKey = `tracacon.einlass.${eventId}.${rehearsal}.ausgabe`;

  const issued = state?.issued ?? 0;
  const called = state?.calledThrough ?? 0;
  const n = Math.min(ENTRY_MAX_CALL, Math.max(0, issued - called));
  const from = called + 1;
  const batchInput = batch ?? String(Math.min(5, n));
  const count = Number(batchInput);
  const canCall = Number.isInteger(count) && count > 0 && count <= n;
  const closed = state?.closed === true;
  const mode = offline ? "offline" : closed ? "closed" : time.manual ? "hold" : time.stopped ? "stop" : state ? "open" : "times";
  const firstInput = first ?? String(state?.firstBatch ?? 0);
  const firstCount = Number(firstInput);
  const validFirst = firstInput !== "" && Number.isInteger(firstCount) && firstCount >= 0 && firstCount <= ENTRY_MAX_CALL;
  const minutes = Number(duration);
  const validMinutes = Number.isInteger(minutes) && minutes >= 1 && minutes <= 360;
  const disable = pending || offline;
  const replacements = state?.replacementSlots ?? 0;
  const canCheck = !disable && !closed && !time.stopped;
  const validNumber = Number.isInteger(Number(admit)) && Number(admit) >= 1 && Number(admit) <= called;
  const mayUndo = lastMiss && lastMiss.calledThrough === state?.calledThrough;
  const pendingTotal = Math.max(0, called - (state?.admitted ?? 0) - (state?.missed ?? 0));
  const numbers = parkNumbers(state);
  const queue = issued > 0 || time.stopped && !closed;

  function send(action: EntryAction, value: number | null = null, revision = state?.revision ?? 0, firstBatch: number | null = null) {
    setError("");
    setNotice("");
    start(async () => {
      let request: string | null = null;
      try {
        if (action === "issue") {
          request = sessionStorage.getItem(tokenKey) ?? crypto.randomUUID();
          sessionStorage.setItem(tokenKey, request);
        }
        const res = await entryCommand({ event: eventId, rehearsal, action, value, revision, request, firstBatch, desk: false });
        if ("error" in res) {
          if (action === "issue" && res.error !== "unavailable") sessionStorage.removeItem(tokenKey);
          setError(res.error);
          return;
        }
        if (action === "issue") sessionStorage.removeItem(tokenKey);
        accept(res.state);
        setReleaseRevision(null);
        setConfirmClose(false);
        if (action === "hold" || action === "close" || action === "call") { setConfirm(null); setBatch(null); }
        if (action === "plan" || action === "stop" || action === "hold") setFirst(null);
        if (res.number != null) {
          setLast(res.number);
          setNotice(t("numberIssued", { number: res.number }));
        } else if (action === "admit" && value !== null) {
          setNotice(t("admittedNumber", { number: value }));
          setAdmit("");
        } else if (action === "miss" && value !== null) {
          setLastMiss({ number: value, calledThrough: res.state?.calledThrough ?? 0 });
          setNotice(t("missedNumber", { number: value }));
          setAdmit("");
        } else if (action === "unmiss" && value !== null) {
          setLastMiss(null);
          setNotice(t("unmissedNumber", { number: value }));
        }
      } catch {
        setError("unavailable");
      }
    });
  }

  const holdButton = <button type="button" className="btn-ghost min-h-12 w-full border-2 border-danger bg-danger/15" disabled={disable} onClick={() => send("hold")}>{t("hold")}</button>;
  const firstField = <label className="min-w-40 flex-1"><span className="label">{t("firstBatch")}</span>
    <input className="input" type="number" min={0} max={ENTRY_MAX_CALL} step={1} value={firstInput} onChange={(e) => setFirst(e.target.value)} /></label>;

  return <div className="grid items-start gap-4 lg:grid-cols-2">
    <div className="min-w-0 space-y-4 lg:sticky lg:top-20">
      <MonitorPanel kind="einlass" eventId={eventId} rehearsal={rehearsal} url={screenUrl}
        preview={<div className="tc-park-preview">{scene && <ParkStage eventId={setup.eventId} scene={scene} times={times} eventName={setup.eventName} dayLabel={setup.dayLabel} rehearsal={rehearsal}
          state={state} time={time} guestQr={setup.guestQr} party={0} />}</div>}>
        {rehearsal && times && <div className="space-y-2 rounded-xl border border-line p-3">
          <p className="text-sm font-bold">{park("tryOut")}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-ghost min-h-11" onClick={() => jump(parkSteps(times)[0].at - 600)}>{park("tryBefore")}</button>
            {parkSteps(times).map((s) => <button key={s.key} type="button" className="btn-ghost min-h-11" onClick={() => jump(s.at - 11)}>{park("tryOpen", { phase: park(`phase.${s.key}`) })}</button>)}
            <button type="button" className="btn-ghost min-h-11" onClick={() => jump(parkSeconds(times.ends) - 4)}>{park("tryEnd")}</button>
            {shift !== null && <button type="button" className="btn-ghost min-h-11" onClick={() => jump(null)}>{park("tryNow")}</button>}
          </div>
        </div>}
      </MonitorPanel>
    </div>

    <div className="min-w-0 space-y-4">
      <section className="card space-y-3">
        <h2 className="text-xl font-bold">{t("control")}</h2>
        <p data-testid="entry-mode" className={`rounded-xl border-2 px-3 py-2 text-lg font-extrabold tabular-nums ${mode === "open" ? "border-ok bg-ok/15" : mode === "times" ? "border-line" : "border-danger bg-danger/15"}`}>
          {t(`modeNow.${mode}`)}{mode === "stop" && ` · ${printTime(time.seconds)}`}
        </p>

        {!closed && time.manual && <div className="space-y-3">
          <p className="text-sm">{t("holdHelp")}</p>
          {releaseRevision !== null && releaseRevision === state?.revision ? <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary min-h-11" disabled={disable} onClick={() => send("release", null, releaseRevision)}>{t("releaseConfirm")}</button>
            <button type="button" className="btn-ghost min-h-11" onClick={() => setReleaseRevision(null)}>{t("cancel")}</button>
          </div> : <button type="button" className="btn-primary min-h-12 w-full" disabled={disable} onClick={() => setReleaseRevision(state?.revision ?? null)}>{t("release")}</button>}
        </div>}

        {!closed && !time.manual && time.stopped && <>
          <button type="button" className="btn-primary min-h-12 w-full" disabled={disable} onClick={() => send("open")}>{t("openNow")}</button>
          <div role="group" aria-label={t("adjustment")}>
            <p className="label">{t("adjustment")}</p>
            <div className="grid grid-cols-5 gap-1.5">{CHANGES.map((c) => <button key={c} type="button" className="btn-ghost min-h-11 px-1 tabular-nums" disabled={disable || c < 0 && time.seconds <= -c * 60}
              aria-label={t(c < 0 ? "shorterBy" : "longerBy", { count: Math.abs(c) })} onClick={() => send("adjust", c)}>{c < 0 ? `−${-c}` : `+${c}`}</button>)}</div>
          </div>
          {holdButton}
          <div className="flex flex-wrap items-end gap-2">{firstField}
            <button type="button" className="btn-ghost min-h-11" disabled={disable || !validFirst || firstCount === (state?.firstBatch ?? 0)} onClick={() => send("plan", firstCount)}>{t("saveFirstBatch")}</button></div>
          <p className="text-sm text-cream/75">{t("automatic")}</p>
        </>}

        {!closed && !time.stopped && <>
          {!state && <button type="button" className="btn-primary min-h-12 w-full" disabled={disable} onClick={() => send("open")}>{t("openNow")}</button>}
          <div className="space-y-2 rounded-xl border border-line p-3" role="group" aria-label={t("stop")}>
            <p className="label">{t("duration")}</p>
            <div className="grid grid-cols-5 gap-1.5">{MINUTES.map((m) => <button key={m} type="button" className={`${minutes === m ? "btn-primary" : "btn-ghost"} min-h-11 px-1`} aria-pressed={minutes === m} onClick={() => setDuration(String(m))}>{m}</button>)}</div>
            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-28 flex-1"><span className="label">{t("ownDuration")}</span>
                <input className="input" type="number" min={1} max={360} step={1} value={duration} onChange={(e) => setDuration(e.target.value)} /></label>
              {firstField}
            </div>
            <button type="button" className="btn-ghost min-h-12 w-full border-2 border-danger bg-danger/15" disabled={disable || !validFirst || !validMinutes}
              onClick={() => send("stop", minutes, state?.revision ?? 0, firstCount)}>{t("timedStop", { count: validMinutes ? minutes : 0 })}</button>
          </div>
          {holdButton}
        </>}

        {closed ? <button type="button" className="btn-primary min-h-12 w-full" disabled={disable} onClick={() => send("open")}>{t("reopen")}</button>
          : confirmClose ? <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-danger min-h-11" disabled={disable} onClick={() => send("close")}>{t("confirmClose")}</button>
            <button type="button" className="btn-ghost min-h-11" onClick={() => setConfirmClose(false)}>{t("cancel")}</button>
          </div> : <button type="button" className="btn-ghost min-h-11" disabled={disable} onClick={() => setConfirmClose(true)}>{t("close")}</button>}
        {error && <p role="alert" className="font-semibold text-danger">{t.has(`errors.${error}`) ? t(`errors.${error}`) : t("errors.unavailable")}</p>}
      </section>

      <section className="card space-y-4" aria-label={t("queue")}>
        <div>
          <h2 className="text-xl font-bold">{t("queue")}</h2>
          <p className="text-sm text-cream/75">{!queue ? t("queueLater") : t("counts", { issued, called, admitted: state?.admitted ?? 0, missed: state?.missed ?? 0 })}</p>
        </div>
        {queue && <>
          <div className="space-y-2">
            <h3 className="font-bold">1. {t("stepIssue")}</h3>
            {time.stopped && !closed ? <>
              <div className="flex items-center gap-3">
                <button type="button" className="btn-primary min-h-12 flex-1" disabled={disable} onClick={() => send("issue")}>{t("issue")}</button>
                {last !== null && last <= issued && <strong className="text-4xl font-black tabular-nums">{t("lastNumber", { number: last })}</strong>}
              </div>
              <p className="text-sm text-cream/75">{t("issueHint")}</p>
            </> : <p className="text-sm text-cream/75">{t("issueLater")}</p>}
          </div>
          <div className="space-y-2">
            <h3 className="font-bold">2. {t("stepCall")}</h3>
            <p className="text-sm">{t("onMonitor")} <strong>{time.stopped || closed ? t("onMonitorStop") : numbers === "call" ? park("numberRange", { from: state!.lastCallFrom, to: called }) : numbers === "wait" ? park("numbersTitle") : t("onMonitorTimes")}</strong></p>
            {time.stopped || closed ? <p className="text-sm text-cream/75">{t("callLater", { count: n })}</p> : n < 1 ? <p className="text-sm text-cream/75">{t("allCalled")}</p> : !confirm ? <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-28 flex-1"><span className="label">{t("batchSize", { count: n })}</span>
                <input className="input" type="number" min={1} max={n} step={1} value={batchInput} onChange={(e) => setBatch(e.target.value)} /></label>
              <button type="button" className="btn-primary min-h-11" disabled={disable || !canCall} onClick={() => setConfirm({ from, count, revision: state?.revision ?? 0 })}>
                {canCall ? t("previewCall", { from, to: from + count - 1 }) : t("call")}</button>
            </div> : <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-primary min-h-12" disabled={disable || confirm.revision !== state?.revision} onClick={() => send("call", confirm.count, confirm.revision)}>{t("confirmCall", { from: confirm.from, to: confirm.from + confirm.count - 1 })}</button>
              <button type="button" className="btn-ghost min-h-11" onClick={() => setConfirm(null)}>{t("cancel")}</button>
              {confirm.revision !== state?.revision && <p className="text-sm text-danger">{t("errors.callChanged")}</p>}
            </div>}
            {replacements > 0 && n > 0 && <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm">{t("replacementSlots", { count: replacements })}</p>
              <button type="button" className="btn-ghost min-h-11" disabled={!canCheck} onClick={() => { setBatch(String(Math.min(n, replacements))); setConfirm(null); }}>{t("useReplacementSlots")}</button>
            </div>}
          </div>
          {pendingTotal > 0 && <div className="space-y-2">
            <h3 className="font-bold">3. {t("stepAdmit")}</h3>
            <p className="label">{t("waitingAtDoor", { count: pendingTotal })}</p>
            <div className="flex flex-wrap gap-2">
              {state?.waitingAtDoor?.map((number) => <button key={number} type="button" className={`${Number(admit) === number ? "btn-primary" : "btn-ghost"} min-h-11 min-w-11`} disabled={!canCheck}
                aria-pressed={Number(admit) === number} onClick={() => setAdmit(String(number))}>{number}</button>)}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              {(state?.waitingAtDoor?.length ?? 0) < pendingTotal && <label className="min-w-28 flex-1"><span className="label">{t("admitNumber")}</span>
                <input className="input" type="number" min={1} max={called} step={1} value={admit} onChange={(e) => setAdmit(e.target.value)} /></label>}
              <button type="button" className="btn-primary min-h-11" disabled={!canCheck || !validNumber} onClick={() => send("admit", Number(admit))}>{t("admit")}</button>
              <button type="button" className="btn-ghost min-h-11" disabled={!canCheck || !validNumber} onClick={() => send("miss", Number(admit))}>{t("markMissing")}</button>
            </div>
            <p className="text-sm text-cream/75">{t("admitHint")}</p>
          </div>}
          {mayUndo && <button type="button" className="btn-ghost min-h-11" disabled={!canCheck} onClick={() => send("unmiss", lastMiss.number)}>{t("undoMissing", { number: lastMiss.number })}</button>}
          {notice && <p role="status" className="font-semibold text-ok">{notice}</p>}
        </>}
      </section>
      {children}
    </div>
  </div>;
}
