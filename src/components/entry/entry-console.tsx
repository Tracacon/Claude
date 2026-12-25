"use client";

/* eslint-disable @next/next/no-img-element -- statischer QR-Code aus dem lokalen QR-Generator */
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { entryCommand } from "@/lib/actions/entry";
import { ENTRY_MAX_CALL, printTime, type EntryAction, type EntryState } from "@/lib/entry-state";
import { useEntryState } from "./use-entry-state";

export function EntryConsole({ eventId, rehearsal, desk, initial, statusUrl, screenUrl, guestUrl, qr, children }: {
  eventId: string; rehearsal: boolean; desk: boolean; initial: EntryState | null; statusUrl: string;
  screenUrl: string; guestUrl: string; qr: string | null; children?: React.ReactNode;
}) {
  const t = useTranslations("Entry");
  const { state, offline, time, accept } = useEntryState(initial, statusUrl);
  const [pending, start] = useTransition();
  const [duration, setDuration] = useState("60");
  const [first, setFirst] = useState<string | null>(null);
  const [releaseRevision, setReleaseRevision] = useState<number | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [change, setChange] = useState("20");
  const [batch, setBatch] = useState("20");
  const [admit, setAdmit] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [lastMiss, setLastMiss] = useState<{ number: number; calledThrough: number } | null>(null);
  const [last, setLast] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<{ from: number; count: number; revision: number } | null>(null);
  const tokenKey = `tracacon.einlass.${eventId}.${rehearsal}.${desk ? "kasse." : ""}ausgabe`;
  const n = Math.min(ENTRY_MAX_CALL, Math.max(0, (state?.issued ?? 0) - (state?.calledThrough ?? 0)));
  const from = (state?.calledThrough ?? 0) + 1;
  const count = Number(batch);
  const canCall = count > 0 && count <= n && Number.isInteger(count);
  const closed = state?.closed === true;
  const firstInput = first ?? String(state?.firstBatch ?? 0);
  const firstCount = Number(firstInput);
  const validFirst = Number.isInteger(firstCount) && firstCount >= 0 && firstCount <= ENTRY_MAX_CALL;
  const disable = pending || offline;
  const replacements = state?.replacementSlots ?? 0;
  const canCheck = !disable && !closed && !time.stopped;
  const validNumber = Number.isInteger(Number(admit)) && Number(admit) >= 1 && Number(admit) <= (state?.calledThrough ?? 0);
  const mayUndo = lastMiss && lastMiss.calledThrough === state?.calledThrough;
  const pendingTotal = Math.max(0, (state?.calledThrough ?? 0) - (state?.admitted ?? 0) - (state?.missed ?? 0));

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
        const res = await entryCommand({ event: eventId, rehearsal, action, value, revision, request, firstBatch, desk });
        if ("error" in res) {
          if (action === "issue" && res.error !== "unavailable") sessionStorage.removeItem(tokenKey);
          setError(res.error);
          return;
        }
        if (action === "issue") sessionStorage.removeItem(tokenKey);
        accept(res.state);
        setReleaseRevision(null);
        if (action === "hold" || action === "close") {
          setConfirm(null);
          setConfirmClose(false);
        }
        if (action === "plan" || action === "stop" || action === "hold") setFirst(null);
        if (res.number != null) {
          setLast(res.number);
          setNotice(t("numberIssued", { number: res.number }));
        } else if (action === "admit" && value !== null) {
          setNotice(t(desk ? "deskDoneNumber" : "admittedNumber", { number: value }));
          setAdmit("");
        } else if (action === "miss" && value !== null) {
          setLastMiss({ number: value, calledThrough: res.state?.calledThrough ?? 0 });
          setNotice(t("missedNumber", { number: value }));
          setAdmit("");
        } else if (action === "unmiss" && value !== null) {
          setLastMiss(null);
          setNotice(t("unmissedNumber", { number: value }));
        } else if (action === "call") setConfirm(null);
      } catch {
        setError("unavailable");
      }
    });
  }

  return <div className="space-y-4">
    <div className="card flex flex-wrap items-center gap-3">
      <strong className={offline ? "text-sun" : closed || time.stopped ? "text-danger" : state ? "text-ok" : ""}>
        {offline ? t("offline") : closed ? t("closed") : time.manual ? t("holdActive") : time.stopped ? `${t(desk ? "deskMode.stop" : "stop")} · ${printTime(time.seconds)}` : state ? t(desk ? "deskMode.open" : "open") : t("notStarted")}
      </strong>
      <a className="btn-ghost ml-auto" href={screenUrl} target="_blank" rel="noopener noreferrer">{t("screenOpen")}</a>
    </div>
    {children}

    <section className="card space-y-3">
      <h2 className="text-xl font-bold">{t(desk ? "deskControl" : "control")}</h2>
      {!desk && !closed && (time.manual ? (
        <div className="space-y-3 rounded-xl border-2 border-danger p-3" role="status">
          <p className="font-bold">{t("holdActive")}</p>
          <p>{t("holdHelp")}</p>
          {releaseRevision !== null && releaseRevision === state?.revision ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-primary min-h-11" disabled={disable} onClick={() => send("release", null, releaseRevision)}>{t("releaseConfirm")}</button>
              <button type="button" className="btn-ghost min-h-11" onClick={() => setReleaseRevision(null)}>{t("cancel")}</button>
            </div>
          ) : <button type="button" className="btn-ghost min-h-11" disabled={disable} onClick={() => setReleaseRevision(state?.revision ?? null)}>{t("release")}</button>}
        </div>
      ) : <button type="button" className="btn-ghost w-full min-h-12 border-2 border-danger bg-danger/15" disabled={disable} onClick={() => send("hold")}>{t("hold")}</button>)}
      {!closed && !time.manual && <div className="flex flex-wrap items-end gap-2">
        {!time.stopped && <label className="min-w-32 flex-1"><span className="label">{t("duration")}</span>
          <input className="input" type="number" min={1} max={360} step={1} value={duration} onChange={(e) => setDuration(e.target.value)} />
        </label>}
        <label className="min-w-32 flex-1"><span className="label">{t("firstBatch")}</span>
          <input className="input" type="number" min={0} max={ENTRY_MAX_CALL} step={1} value={firstInput} onChange={(e) => setFirst(e.target.value)} />
        </label>
        {time.stopped ? <button type="button" className="btn-ghost min-h-11" disabled={disable || !validFirst || firstCount === (state?.firstBatch ?? 0)} onClick={() => send("plan", firstCount)}>{t("saveFirstBatch")}</button>
          : <button type="button" className="btn-ghost min-h-11 border-danger bg-danger/15" disabled={disable || !validFirst || Number(duration) < 1 || Number(duration) > 360 || !Number.isInteger(Number(duration))} onClick={() => send("stop", Number(duration), state?.revision ?? 0, firstCount)}>{t(desk ? "deskMode.stop" : "timedStop")}</button>}
      </div>}
      {!closed && !time.manual && time.stopped && <p className="text-sm font-semibold text-cream/85">{t("savedFirstBatch", { count: state?.firstBatch ?? 0 })}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {!time.manual && <button type="button" className="btn-ghost min-h-11 border-ok bg-ok/15" disabled={disable || (!!state && !time.stopped && !closed) || confirmClose} onClick={() => send("open")}>{closed ? t(desk ? "deskReopen" : "reopen") : t(desk ? "deskMode.open" : "openNow")}</button>}
        {!closed && (confirmClose ? <>
          <button type="button" className="btn-ghost min-h-11 border-danger bg-danger/15" disabled={disable} onClick={() => send("close")}>{t("confirmClose")}</button>
          <button type="button" className="btn-ghost" onClick={() => setConfirmClose(false)}>{t("cancel")}</button>
        </> : <button type="button" className="btn-ghost min-h-11 border-danger" disabled={disable} onClick={() => setConfirmClose(true)}>{t(desk ? "deskClose" : "close")}</button>)}
      </div>
      {time.stopped && !time.manual && <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-32 flex-1"><span className="label">{t("adjustment")}</span>
          <input className="input" type="number" min={1} max={360} step={1} value={change} onChange={(e) => setChange(e.target.value)} />
        </label>
        <button type="button" className="btn-ghost border-ok" disabled={disable || Number(change) < 1 || Number(change) > 360 || !Number.isInteger(Number(change))} onClick={() => send("adjust", -Number(change))}>{t("shorter")}</button>
        <button type="button" className="btn-ghost border-danger" disabled={disable || Number(change) < 1 || Number(change) > 360 || !Number.isInteger(Number(change))} onClick={() => send("adjust", Number(change))}>{t("longer")}</button>
      </div>}
      {!time.manual && <p className="text-sm text-cream/75">{t(closed ? (desk ? "deskClosedCopy" : "closedCopy") : (desk ? "deskAutomatic" : "automatic"))}</p>}
    </section>

    <section className="card space-y-3">
      <h2 className="text-xl font-bold">{t("queue")}</h2>
      <p className="text-sm text-cream/75">{t(desk ? "deskCounts" : "counts", { issued: state?.issued ?? 0, called: state?.calledThrough ?? 0, admitted: state?.admitted ?? 0, missed: state?.missed ?? 0 })}</p>
      {last !== null && <p className="text-4xl font-black tabular-nums">{t("lastNumber", { number: last })}</p>}
      <button type="button" className="btn-primary min-h-11" disabled={disable || !time.stopped} onClick={() => send("issue")}>{t("issue")}</button>
      <p className="text-sm text-cream/75">{t("issueHint")}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-32 flex-1"><span className="label">{t("batchSize")}</span>
          <input className="input" type="number" min={1} max={Math.max(n,1)} step={1} value={batch} onChange={(e) => { setBatch(e.target.value); setConfirm(null); }} />
        </label>
        {!confirm ? <button type="button" className="btn-ghost" disabled={disable || closed || time.stopped || !canCall} onClick={() => setConfirm({ from, count, revision: state?.revision ?? 0 })}>
          {canCall ? t("previewCall", { from, to: from + count - 1 }) : t("call")}
        </button> : <div className="space-x-2">
          <button type="button" className="btn-primary" disabled={disable || closed || time.stopped || confirm.revision !== state?.revision} onClick={() => send("call", confirm.count, confirm.revision)}>{t("confirmCall", { from: confirm.from, to: confirm.from + confirm.count - 1 })}</button>
          {confirm.revision !== state?.revision && <p className="text-sm text-sun">{t("errors.callChanged")}</p>}
          <button type="button" className="btn-ghost" onClick={() => setConfirm(null)}>{t("cancel")}</button>
        </div>}
      </div>
      {replacements > 0 && <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-cream/85">{t("replacementSlots", { count: replacements })}</p>
        <button type="button" className="btn-ghost" disabled={!canCheck || n < 1} onClick={() => { setBatch(String(Math.min(n, replacements))); setConfirm(null); }}>{t("useReplacementSlots")}</button>
      </div>}
      {n > 0 && !canCall && <p className="text-sm text-cream/75">{t("batchMax", { count: n })}</p>}
      {!!pendingTotal && <div>
        <p className="label">{t("waitingAtDoor", { count: pendingTotal })}</p>
        <div className="flex flex-wrap gap-2">
          {state?.waitingAtDoor?.map(number => <button key={number} type="button" className={Number(admit) === number ? "btn-primary min-h-11" : "btn-ghost min-h-11"} disabled={!canCheck}
            aria-pressed={Number(admit) === number} onClick={() => setAdmit(String(number))}>{number}</button>)}
        </div>
      </div>}
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-32 flex-1"><span className="label">{t("admitNumber")}</span>
          <input className="input" type="number" min={1} max={state?.calledThrough ?? 1} step={1} value={admit} onChange={(e) => setAdmit(e.target.value)} />
        </label>
        <button type="button" className="btn-primary min-h-11" disabled={!canCheck || !validNumber} onClick={() => send("admit", Number(admit))}>{t(desk ? "deskDone" : "admit")}</button>
        <button type="button" className="btn-ghost min-h-11" disabled={!canCheck || !validNumber} onClick={() => send("miss", Number(admit))}>{t("markMissing")}</button>
      </div>
      {mayUndo && <button type="button" className="btn-ghost" disabled={!canCheck} onClick={() => send("unmiss", lastMiss.number)}>{t("undoMissing", { number: lastMiss.number })}</button>}
      <p className="text-sm text-cream/75">{t(desk ? "deskAdmitHint" : "admitHint")}</p>
      {notice && <p role="status" className="font-semibold text-ok">{notice}</p>}
      {error && <p role="alert" className="font-semibold text-danger">{t.has(`errors.${error}`) ? t(`errors.${error}`) : t("errors.unavailable")}</p>}
    </section>

    <section className="card space-y-2 print:border-0">
      <h2 className="text-xl font-bold">{t(desk ? "deskGuest" : "guest")}</h2>
      {qr && <img className="size-44 rounded-lg" width={176} height={176} src={qr} alt={t("guestQr")} />}
      <a className="link" href={guestUrl} target="_blank" rel="noopener noreferrer">{t("guestOpen")}</a>
      {!rehearsal && <p className="text-sm text-cream/75">{t(desk ? "deskGuestHelp" : "guestHelp")}</p>}
    </section>
  </div>;
}
