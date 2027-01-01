"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { EntryWaitControl } from "./entry-wait-control";
import { publishDeskDisplay } from "@/lib/desk-handoff-display";
import { useDeskDisplay } from "./use-desk-display";
import { entryCommand } from "@/lib/actions/entry";
import { ENTRY_MAX_CALL, pauseReasons, printTime, type EntryAction, type EntryState, type PauseReason } from "@/lib/entry-state";
import { entryReason } from "@/lib/actions/entry";
import { parkNumbers, parkSeconds, parkSteps } from "@/lib/park-monitor";
import { MonitorPanel, type MonitorStatus } from "./monitor-panel";
import { ParkStage, useParkScene, type ParkSetup } from "./park-stage";
import { useEntryState } from "./use-entry-state";

const MINUTES = [5, 10, 15, 30, 60];
const CHANGES = [-10, -5, 5, 10, 30];

/** Status und Belegung immer sichtbar; die drei Arbeitsabläufe stehen getrennt darunter. */
export function EntryConsole({ setup, initial, statusUrl, screenUrl, occupancy, scanner, after, entryDigital=false }: {
  setup: ParkSetup; initial: EntryState | null; statusUrl: string; screenUrl: string;
  /** Gate controls and live capacity are always visible; each workflow uses its own panel. */
  occupancy: ReactNode; scanner: ReactNode;
  after?: ReactNode; entryDigital?:boolean;
}) {
  const t = useTranslations("Entry");
  const park = useTranslations("Park");
  const monitorText = useTranslations("Monitor");
  const [workspace,setWorkspace] = useState<"queue"|"monitor">("queue");
  const [monitorStatus,setMonitorStatus] = useState<MonitorStatus>("none");
  const { eventId, rehearsal } = setup;
  const [digital,setDigital]=useState(entryDigital);
  const handoff=useDeskDisplay(eventId,rehearsal,"entry");
  const live = useEntryState(initial, statusUrl);
  const { state, offline, time, accept } = live;
  const { scene, times, shift, jump } = useParkScene(setup, live);
  const [pending, start] = useTransition();
  const [length, setLength] = useState("15");
  const [planning, setPlanning] = useState(false);
  const [reasonPick, setReasonPick] = useState<PauseReason>("spread");
  const [reasonTouched, setReasonTouched] = useState(false);
  const [reasonOwn, setReasonOwn] = useState<{ reason: PauseReason; revision: number } | null>(null);
  const [first, setFirst] = useState<string | null>(null);
  const [releaseRevision, setReleaseRevision] = useState<number | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [batch, setBatch] = useState<string | null>(null);
  const [admit, setAdmit] = useState<string|null>(null);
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
  const minutes = Number(length);
  const validMinutes = Number.isInteger(minutes) && minutes >= 1 && minutes <= 360;
  const disable = pending || offline;
  const replacements = state?.replacementSlots ?? 0;
  const canCheck = !disable && !closed && !time.stopped;
  // Make the next open number actionable in one tap, never automatically admit.
  // An explicitly selected number stays selected (and cannot silently change to another guest).
  const selectedNumber = admit ?? (state?.waitingAtDoor?.[0]?.toString() ?? "");
  const selected = Number(selectedNumber);
  const mayUndo = lastMiss && lastMiss.calledThrough === state?.calledThrough;
  const pendingTotal = Math.max(0, called - (state?.admitted ?? 0) - (state?.missed ?? 0));
  const allDoorNumbersKnown = (state?.waitingAtDoor?.length ?? 0) >= pendingTotal;
  const validNumber = Number.isInteger(selected) && selected >= 1 && selected <= called &&
    (!allDoorNumbersKnown || state?.waitingAtDoor?.includes(selected) === true);
  const numbers = parkNumbers(state);
  const queue = issued > 0 || time.stopped && !closed;
  const paused = !closed && time.stopped;
  // Der eigene Wechsel gilt sofort, bis der Server den neuen Stand meldet.
  const reasonNow = reasonOwn && reasonOwn.revision === state?.revision ? reasonOwn.reason : state?.pauseReason ?? null;

  function openGate() {
    setPlanning(false); setConfirmClose(false);
    if (time.manual && !closed) setReleaseRevision(state?.revision ?? null);
    else if (mode !== "open") send("open");
  }
  function saveReason(reason: PauseReason) {
    setReasonOwn({ reason, revision: state?.revision ?? 0 });
    start(async () => {
      const res = await entryReason({ event: eventId, rehearsal, reason }).catch(() => ({ error: "unavailable" }));
      if ("error" in res) { setError(res.error); setReasonOwn(null); }
    });
  }
  function startPause() {
    const reason = reasonPick;
    setReasonOwn({ reason, revision: (state?.revision ?? 0) + 1 });
    // Erst der Grund, dann die Pause: So zeigt der Monitor nie einen alten Grund.
    setError("");
    start(async () => {
      const saved = await entryReason({ event: eventId, rehearsal, reason }).catch(() => ({ error: "unavailable" }));
      if ("error" in saved && saved.error !== "missing") { setError(saved.error); return; }
      setPlanning(false);
      if (length === "hold") send("hold"); else send("stop", minutes, state?.revision ?? 0, firstCount);
    });
  }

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
        if(["open","close","release","call"].includes(action)) publishDeskDisplay(eventId,rehearsal,null,"entry");
        setReleaseRevision(null);
        setConfirmClose(false);
        if (action === "hold" || action === "close" || action === "call") { setConfirm(null); setBatch(null); }
        if (action === "plan" || action === "stop" || action === "hold") setFirst(null);
        if (res.number != null) {
          setLast(res.number);
          setNotice(t("numberIssued", { number: res.number }));
        } else if (action === "admit" && value !== null) {
          setNotice(t("admittedNumber", { number: value }));
          setAdmit(null);
        } else if (action === "miss" && value !== null) {
          setLastMiss({ number: value, calledThrough: res.state?.calledThrough ?? 0 });
          setNotice(t("missedNumber", { number: value }));
          setAdmit(null);
        } else if (action === "unmiss" && value !== null) {
          setLastMiss(null);
          setNotice(t("unmissedNumber", { number: value }));
        }
      } catch {
        setError("unavailable");
      }
    });
  }

  const firstField = <label className="min-w-40 flex-1"><span className="label">{t("firstBatch")}</span>
    <input className="input" type="number" min={0} max={ENTRY_MAX_CALL} step={1} value={firstInput} onChange={(e) => setFirst(e.target.value)} /></label>;

  function chooseWorkspace(pane: typeof workspace) {
    setWorkspace(pane);
    // On a handset, the selected workflow opens immediately below the sticky shortcuts.
    if (window.matchMedia("(max-width: 767px)").matches) {
      requestAnimationFrame(() => requestAnimationFrame(() =>
        document.getElementById(`entry-panel-${pane}`)?.scrollIntoView({block:"start",behavior:"auto"})));
    }
  }

  return <div className="grid items-start gap-2 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:grid-rows-[auto_auto_1fr]" data-testid="entry-dashboard">
      <section id="entry-overview" className="panel scroll-mt-24 space-y-2 p-3 sm:p-4 md:col-start-1 md:row-start-1" aria-label={t("control")} data-testid="entry-gate">
        <h2 className="text-lg font-extrabold">{t("control")}</h2>
        <p data-testid="entry-mode" className={`rounded-xl border-2 px-3 py-2 text-lg font-extrabold tabular-nums ${mode === "open" ? "border-ok bg-ok/15" : mode === "times" ? "border-line" : "border-danger bg-danger/15"}`}>
          {t(`modeNow.${mode}`)}{mode === "stop" && ` · ${printTime(time.seconds)}`}{paused && reasonNow && ` · ${t(`reason.${reasonNow}`)}`}
        </p>
        {/* Drei Zustände, mehr nicht: offen, Pause, geschlossen */}
        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={t("stateChoice")}>
          <button type="button" className={`${mode === "open" ? "btn-primary" : "btn-ghost"} min-h-12 px-1 text-[15px] font-extrabold sm:text-lg`} aria-pressed={mode === "open"} disabled={disable}
            onClick={openGate}>{t("stateOpen")}</button>
          <button type="button" className={`${paused || planning ? "btn-primary" : "btn-ghost"} min-h-12 px-1 text-[15px] font-extrabold sm:text-lg`} aria-pressed={paused} disabled={disable || closed}
            onClick={() => { setPlanning(!paused && !planning); setLength("15"); setReasonPick("spread"); setReasonTouched(false); setConfirmClose(false); setReleaseRevision(null); }}>{t("statePause")}</button>
          <button type="button" className={`${closed ? "btn-primary" : "btn-ghost"} min-h-12 px-1 text-[15px] font-extrabold sm:text-lg`} aria-pressed={closed} disabled={disable || closed}
            onClick={() => { setConfirmClose(true); setPlanning(false); setReleaseRevision(null); }}>{t("stateClosed")}</button>
        </div>

        {confirmClose && !closed && <div className="space-y-2 rounded-xl border-2 border-danger p-3" role="alertdialog" aria-label={t("close")}>
          <p className="text-sm">{t("closeHelp")}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-danger min-h-11" disabled={disable} onClick={() => send("close")}>{t("confirmClose")}</button>
            <button type="button" className="btn-ghost min-h-11" onClick={() => setConfirmClose(false)}>{t("cancel")}</button>
          </div>
        </div>}

        {releaseRevision !== null && releaseRevision === state?.revision && <div className="space-y-2 rounded-xl border-2 border-ok p-3" role="alertdialog" aria-label={t("release")}>
          <p className="text-sm">{t("holdHelp")}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary min-h-11" disabled={disable} onClick={() => send("release", null, releaseRevision)}>{t("releaseConfirm")}</button>
            <button type="button" className="btn-ghost min-h-11" onClick={() => setReleaseRevision(null)}>{t("cancel")}</button>
          </div>
        </div>}

        {/* Grund der Pause: vorher wählen oder während der Pause ändern */}
        {(planning || paused) && !closed && <div role="group" aria-label={t("pauseWhy")}>
          <p className="label">{t("pauseWhy")}</p>
          <div className="grid grid-cols-2 gap-1.5">{pauseReasons.map((r) => <button key={r} type="button" aria-pressed={(paused ? reasonNow : reasonPick) === r}
            className={`${(paused ? reasonNow : reasonPick) === r ? "btn-primary" : "btn-ghost"} min-h-11 px-2 text-sm`} disabled={disable}
            onClick={() => { if (paused) saveReason(r); else { setReasonPick(r); setReasonTouched(true); } }}>{t(`reason.${r}`)}</button>)}</div>
        </div>}

        {planning && !paused && !closed && <div className="space-y-2 rounded-xl border border-line p-3" role="group" aria-label={t("pauseHow")}>
          <p className="label">{t("pauseHow")}</p>
          <div className="grid grid-cols-3 gap-1.5">
            {MINUTES.map((m) => <button key={m} type="button" className={`${length === String(m) ? "btn-primary" : "btn-ghost"} min-h-11 px-1`} aria-pressed={length === String(m)}
              onClick={() => setLength(String(m))}>{t("minutesShort", { count: m })}</button>)}
            <button type="button" className={`${length === "hold" ? "btn-primary" : "btn-ghost"} col-span-3 min-h-11 px-1`} aria-pressed={length === "hold"}
              onClick={() => { setLength("hold"); if (!reasonTouched) setReasonPick("full"); }}>{t("untilRelease")}</button>
          </div>
          {length !== "hold" && <details>
            <summary className="cursor-pointer text-sm">{t("moreOptions")}</summary>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <label className="min-w-28 flex-1"><span className="label">{t("ownDuration")}</span>
                <input className="input" type="number" min={1} max={360} step={1} value={length} onChange={(e) => setLength(e.target.value)} /></label>
              {firstField}
            </div>
          </details>}
          <button type="button" className="btn-ghost min-h-12 w-full border-2 border-danger bg-danger/15 font-extrabold" disabled={disable || (length !== "hold" && (!validFirst || !validMinutes))}
            onClick={startPause}>{length === "hold" ? t("startHold") : t("timedStop", { count: validMinutes ? minutes : 0 })}</button>
          <p className="text-sm text-cream/75">{t("pauseHelp")}</p>
        </div>}

        {!closed && !time.manual && time.stopped && <>
          <div role="group" aria-label={t("adjustment")}>
            <p className="label">{t("adjustment")}</p>
            <div className="grid grid-cols-5 gap-1.5">{CHANGES.map((c) => <button key={c} type="button" className="btn-ghost min-h-11 px-1 tabular-nums" disabled={disable || c < 0 && time.seconds <= -c * 60}
              aria-label={t(c < 0 ? "shorterBy" : "longerBy", { count: Math.abs(c) })} onClick={() => send("adjust", c)}>{c < 0 ? `−${-c}` : `+${c}`}</button>)}</div>
          </div>
          <details>
            <summary className="cursor-pointer text-sm">{t("moreOptions")}</summary>
            <div className="mt-2 flex flex-wrap items-end gap-2">{firstField}
              <button type="button" className="btn-ghost min-h-11" disabled={disable || !validFirst || firstCount === (state?.firstBatch ?? 0)} onClick={() => send("plan", firstCount)}>{t("saveFirstBatch")}</button></div>
            <p className="mt-1 text-sm text-cream/75">{t("automatic")}</p>
          </details>
          <button type="button" className="btn-ghost min-h-11 w-full" disabled={disable} onClick={() => send("hold")}>{t("toHold")}</button>
        </>}
        {error && <p role="alert" className="font-semibold text-danger">{t.has(`errors.${error}`) ? t(`errors.${error}`) : t("errors.unavailable")}</p>}
      </section>

    <div className="sticky top-[calc(3.75rem+env(safe-area-inset-top))] z-10 grid grid-cols-3 gap-1 rounded-xl border border-line bg-night-2 p-1 md:static md:col-start-1 md:row-start-2 md:grid-cols-2" role="group" aria-label={t("workspaceChoice")} data-testid="entry-workspace">
      <button type="button" className="btn-ghost min-h-11 min-w-0 px-1 text-[13px] leading-tight md:hidden" onClick={()=>document.getElementById("entry-overview")?.scrollIntoView({block:"start",behavior:"auto"})}>{t("workspace.overview")}</button>
      {(["queue","monitor"] as const).map((pane) => <button key={pane} type="button" className={`${workspace===pane?"btn-primary":"btn-ghost"} min-h-11 min-w-0 px-1 text-sm leading-tight sm:text-base`} aria-pressed={workspace===pane} aria-controls={`entry-panel-${pane}`} aria-describedby={pane==="monitor"?"entry-monitor-connection":undefined} onClick={()=>chooseWorkspace(pane)}>{t(`workspace.${pane}`)}{pane==="queue"&&pendingTotal>0&&<span className="rounded-full bg-night-3 px-1.5 py-0.5 text-xs font-black text-cream tabular-nums">{pendingTotal}</span>}{pane==="monitor"&&<span aria-hidden title={monitorText(`status.${monitorStatus}`)} className={`size-2.5 shrink-0 rounded-full border border-cream/50 ${monitorStatus==="on"?"bg-ok":monitorStatus==="none"?"bg-cream/40":"bg-danger"}`}/>}</button>)}
      <span className="sr-only" id="entry-monitor-connection">{monitorText(`status.${monitorStatus}`)}</span>
    </div>
    <div className="min-w-0 [&>section]:!p-3 sm:[&>section]:!p-4 md:sticky md:top-20 md:col-start-2 md:row-span-3 md:row-start-1" data-testid="entry-occupancy">{occupancy}</div>
    <div id="entry-panel-queue" className="min-w-0 scroll-mt-32 md:col-start-1 md:row-start-3" hidden={workspace!=="queue"} data-testid="entry-panel-queue">
      <section className="panel space-y-3 p-3 sm:p-4" aria-label={t("queue")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold">{t("queue")}</h2>
          {scanner}
        </div>
        <p className="text-xs text-cream/75">{t("separateTicketCheck")}</p>
        {!queue && <p className="text-sm text-cream/75">{t("queueLater")}</p>}
        <dl className="grid grid-cols-4 gap-1.5" aria-label={t("counts", { issued, called, admitted: state?.admitted ?? 0, missed: state?.missed ?? 0 })}>
          {([["issued",issued],["waiting",Math.max(0,issued-called)],["atDoor",pendingTotal],["admitted",state?.admitted??0]] as const).map(([key,value])=><div key={key} className={`min-w-0 rounded-lg border px-2 py-1.5 ${key==="atDoor"&&value>0?"border-sun bg-sun/10":"border-line bg-night-3"}`}><dt className="break-words text-[11px] font-bold leading-tight text-cream/85 sm:text-xs">{t(`queueMetric.${key}`)}</dt><dd className="text-xl font-black tabular-nums sm:text-2xl">{value}</dd></div>)}
        </dl>
        {!!state?.missed && <p className="text-xs text-cream/75">{t("queueMissed",{count:state.missed})}</p>}
        <div className="grid items-start gap-2 lg:grid-cols-2">
          <div className="min-w-0 space-y-2 rounded-xl border border-line bg-night-3 p-3">
            <h3 className="font-extrabold">1. {t("stepIssue")}</h3>
            <EntryWaitControl event={eventId} rehearsal={rehearsal} enabled={digital} onEnabledChange={setDigital} canIssue={!disable&&!closed&&(time.stopped||issued>(state?.admitted??0)+(state?.missed??0))}/>
            {!digital && time.stopped && !closed ? <>
              <div className="space-y-2">
                <button type="button" className="btn-primary min-h-12 w-full" disabled={disable} onClick={() => send("issue")}>{t("issue")}</button>
                {last !== null && last <= issued && <strong className="block text-3xl font-black tabular-nums">{t("lastNumber", { number: last })}</strong>}
              </div>
              <p className="text-sm text-cream/75">{t("issueHint")}</p>
            </> : !digital ? <p className="text-sm text-cream/75">{t("issueLater")}</p> : null}
          </div>
          <div className="min-w-0 space-y-2 rounded-xl border border-line bg-night-3 p-3">
            <h3 className="font-extrabold">2. {t("stepCall")}</h3>
            <p className="text-sm">{t("onMonitor")} <strong>{time.stopped || closed ? t("onMonitorStop") : numbers === "call" ? park("numberRange", { from: state!.lastCallFrom, to: called }) : numbers === "wait" ? park("numbersTitle") : t("onMonitorTimes")}</strong></p>
            {time.stopped || closed ? <p className="text-sm text-cream/75">{t("callLater", { count: n })}</p> : n < 1 ? <p className="text-sm text-cream/75">{t(issued ? "allCalled" : "queueEmpty")}</p> : !confirm ? <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-0 flex-1"><span className="label">{t("batchSize", { count: n })}</span>
                <input className="input" type="number" min={1} max={n} step={1} value={batchInput} onChange={(e) => setBatch(e.target.value)} /></label>
              <button type="button" className="btn-primary min-h-11 w-full" disabled={disable || !canCall} onClick={() => setConfirm({ from, count, revision: state?.revision ?? 0 })}>
                {canCall ? t("previewCall", { from, to: from + count - 1 }) : t("call")}</button>
            </div> : <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-primary min-h-12 w-full" disabled={disable || confirm.revision !== state?.revision} onClick={() => send("call", confirm.count, confirm.revision)}>{t("confirmCall", { from: confirm.from, to: confirm.from + confirm.count - 1 })}</button>
              <button type="button" className="btn-ghost min-h-11" onClick={() => setConfirm(null)}>{t("cancel")}</button>
              {confirm.revision !== state?.revision && <p className="text-sm text-danger">{t("errors.callChanged")}</p>}
            </div>}
            {replacements > 0 && n > 0 && <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm">{t("replacementSlots", { count: replacements })}</p>
              <button type="button" className="btn-ghost min-h-11" disabled={!canCheck} onClick={() => { setBatch(String(Math.min(n, replacements))); setConfirm(null); }}>{t("useReplacementSlots")}</button>
            </div>}
          </div>
          <div className="min-w-0 space-y-2 rounded-xl border border-line bg-night-3 p-3 lg:col-span-2">
            <h3 className="font-extrabold">3. {t("stepAdmit")}</h3>
            <p className="text-sm font-bold">{t("actualAdmissionHelp")}</p>
            {pendingTotal > 0 ? <>
            <p className="label">{t("waitingAtDoor", { count: pendingTotal })}</p>
            <div className="flex max-h-36 flex-wrap gap-2 overflow-y-auto">
              {state?.waitingAtDoor?.map((number) => <button key={number} type="button" className={`${selected === number ? "btn-primary" : "btn-ghost"} min-h-11 min-w-11`} disabled={!canCheck}
                aria-pressed={selected === number} onClick={() => setAdmit(String(number))}>{number}</button>)}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              {((state?.waitingAtDoor?.length ?? 0) < pendingTotal || pendingTotal > 12) && <label className="min-w-28 flex-1"><span className="label">{t("admitNumber")}</span>
                <input className="input" type="number" min={1} max={called} step={1} value={selectedNumber} onChange={(e) => setAdmit(e.target.value)} /></label>}
              <button type="button" className="btn-primary min-h-11 w-full lg:w-auto lg:flex-1" disabled={!canCheck || !validNumber} onClick={() => send("admit", selected)}>{validNumber ? t("admitSelected",{number:selected}) : t("admit")}</button>
              <button type="button" className="btn-ghost min-h-11 w-full lg:w-auto lg:flex-1" disabled={!canCheck || !validNumber} onClick={() => send("miss", selected)}>{validNumber ? t("missingSelected",{number:selected}) : t("markMissing")}</button>
            </div>
            <p className="text-xs text-cream/75">{t("admitHint")}</p>
            </> : <p className="text-sm text-cream/75">{t("nobodyAtDoor")}</p>}
            {mayUndo && <button type="button" className="btn-ghost min-h-11 w-full" disabled={!canCheck} onClick={() => send("unmiss", lastMiss.number)}>{t("undoMissing", { number: lastMiss.number })}</button>}
          </div>
        </div>
        {notice && <p role="status" className="font-semibold text-ok">{notice}</p>}
      </section>
    </div>
    <div id="entry-panel-monitor" className="min-w-0 scroll-mt-32 space-y-3 md:col-start-1 md:row-start-3" hidden={workspace !== "monitor"} data-testid="entry-panel-monitor">
      <MonitorPanel kind="einlass" eventId={eventId} rehearsal={rehearsal} url={screenUrl} onStatus={setMonitorStatus}
        preview={<div className="tc-park-preview">{workspace==="monitor" && scene && <ParkStage eventId={setup.eventId} scene={scene} times={times} eventName={setup.eventName} dayLabel={setup.dayLabel} rehearsal={rehearsal}
          state={state} time={time} guestQr={digital?null:setup.guestQr} handoff={digital&&!offline?handoff:null} watchQr={setup.watchQr} party={0} />}</div>}>
        {rehearsal && times && <div className="space-y-2 rounded-xl border border-line p-3">
          <p className="text-sm font-bold">{park("tryOut")}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-ghost min-h-11" onClick={() => jump(parkSteps(times)[0].at - 3605)}>{park("tryHour")}</button>
            <button type="button" className="btn-ghost min-h-11" onClick={() => jump(parkSteps(times)[0].at - 600)}>{park("tryBefore")}</button>
            {parkSteps(times).map((s) => <button key={s.key} type="button" className="btn-ghost min-h-11" onClick={() => jump(s.at - 11)}>{park("tryOpen", { phase: park(`phase.${s.key}`) })}</button>)}
            <button type="button" className="btn-ghost min-h-11" onClick={() => jump(parkSeconds(times.ends) - 4)}>{park("tryEnd")}</button>
            {shift !== null && <button type="button" className="btn-ghost min-h-11" onClick={() => jump(null)}>{park("tryNow")}</button>}
          </div>
        </div>}
      </MonitorPanel>
      {after}
    </div>

  </div>;
}
