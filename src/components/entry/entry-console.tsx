"use client";

/* eslint-disable @next/next/no-img-element -- statischer QR-Code aus dem lokalen QR-Generator */
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { entryCommand } from "@/lib/actions/entry";
import { ENTRY_MAX_CALL, printTime, type EntryAction, type EntryState } from "@/lib/entry-state";
import { useEntryState } from "./use-entry-state";

export function EntryConsole({ eventId, rehearsal, initial, statusUrl, screenUrl, guestUrl, qr }: {
  eventId: string; rehearsal: boolean; initial: EntryState | null; statusUrl: string;
  screenUrl: string; guestUrl: string; qr: string | null;
}) {
  const t = useTranslations("Entry");
  const { state, offline, time, accept } = useEntryState(initial, statusUrl);
  const [pending, start] = useTransition();
  const [duration, setDuration] = useState("60");
  const [change, setChange] = useState("20");
  const [batch, setBatch] = useState("30");
  const [admit, setAdmit] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [last, setLast] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<{ from: number; count: number; revision: number } | null>(null);
  const tokenKey = `tracacon.einlass.${eventId}.${rehearsal}.ausgabe`;
  const n = Math.min(ENTRY_MAX_CALL, Math.max(0, (state?.issued ?? 0) - (state?.calledThrough ?? 0)));
  const from = (state?.calledThrough ?? 0) + 1;
  const count = Number(batch);
  const canCall = count > 0 && count <= n && Number.isInteger(count);
  const disable = pending || offline;

  function send(action: EntryAction, value: number | null = null, revision = state?.revision ?? 0) {
    setError("");
    setNotice("");
    start(async () => {
      let request: string | null = null;
      try {
        if (action === "issue") {
          request = sessionStorage.getItem(tokenKey) ?? crypto.randomUUID();
          sessionStorage.setItem(tokenKey, request);
        }
        const res = await entryCommand({ event: eventId, rehearsal, action, value, revision, request });
        if ("error" in res) {
          if (action === "issue" && res.error !== "unavailable") sessionStorage.removeItem(tokenKey);
          setError(res.error);
          return;
        }
        if (action === "issue") sessionStorage.removeItem(tokenKey);
        accept(res.state);
        if (res.number != null) {
          setLast(res.number);
          setNotice(t("numberIssued", { number: res.number }));
        } else if (action === "admit" && value !== null) {
          setNotice(t("admittedNumber", { number: value }));
          setAdmit("");
        } else if (action === "call") setConfirm(null);
      } catch {
        setError("unavailable");
      }
    });
  }

  return <div className="space-y-4">
    <div className="card flex flex-wrap items-center gap-3">
      <strong className={offline ? "text-sun" : time.stopped ? "text-danger" : state ? "text-ok" : ""}>
        {offline ? t("offline") : time.stopped ? `${t("stop")} · ${printTime(time.seconds)}` : state ? t(state.hasQueue ? "byNumber" : "open") : t("notStarted")}
      </strong>
      <a className="btn-ghost ml-auto" href={screenUrl} target="_blank" rel="noopener noreferrer">{t("screenOpen")}</a>
    </div>

    <section className="card space-y-3">
      <h2 className="text-xl font-bold">{t("control")}</h2>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-32 flex-1"><span className="label">{t("duration")}</span>
          <input className="input" type="number" min={1} max={360} step={1} value={duration} onChange={(e) => setDuration(e.target.value)} />
        </label>
        <button type="button" className="btn-ghost min-h-11 border-danger bg-danger/15" disabled={disable || time.stopped || Number(duration) < 1 || Number(duration) > 360 || !Number.isInteger(Number(duration))} onClick={() => send("stop", Number(duration))}>{t("stop")}</button>
        <button type="button" className="btn-ghost min-h-11 border-ok bg-ok/15" disabled={disable || (!!state && !time.stopped)} onClick={() => send("open")}>{t("openNow")}</button>
      </div>
      {time.stopped && <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-32 flex-1"><span className="label">{t("adjustment")}</span>
          <input className="input" type="number" min={1} max={360} step={1} value={change} onChange={(e) => setChange(e.target.value)} />
        </label>
        <button type="button" className="btn-ghost border-ok" disabled={disable || Number(change) < 1 || Number(change) > 360 || !Number.isInteger(Number(change))} onClick={() => send("adjust", -Number(change))}>{t("shorter")}</button>
        <button type="button" className="btn-ghost border-danger" disabled={disable || Number(change) < 1 || Number(change) > 360 || !Number.isInteger(Number(change))} onClick={() => send("adjust", Number(change))}>{t("longer")}</button>
      </div>}
      <p className="text-sm text-cream/75">{t("automatic")}</p>
    </section>

    <section className="card space-y-3">
      <h2 className="text-xl font-bold">{t("queue")}</h2>
      <p className="text-sm text-cream/75">{t("counts", { issued: state?.issued ?? 0, called: state?.calledThrough ?? 0, admitted: state?.admitted ?? 0 })}</p>
      {last !== null && <p className="text-4xl font-black tabular-nums">{t("lastNumber", { number: last })}</p>}
      <button type="button" className="btn-primary min-h-11" disabled={disable || !time.stopped} onClick={() => send("issue")}>{t("issue")}</button>
      <p className="text-sm text-cream/75">{t("issueHint")}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-32 flex-1"><span className="label">{t("batchSize")}</span>
          <input className="input" type="number" min={1} max={Math.max(n,1)} step={1} value={batch} onChange={(e) => { setBatch(e.target.value); setConfirm(null); }} />
        </label>
        {!confirm ? <button type="button" className="btn-ghost" disabled={disable || time.stopped || !canCall} onClick={() => setConfirm({ from, count, revision: state?.revision ?? 0 })}>
          {canCall ? t("previewCall", { from, to: from + count - 1 }) : t("call")}
        </button> : <div className="space-x-2">
          <button type="button" className="btn-primary" disabled={disable || time.stopped || confirm.revision !== state?.revision} onClick={() => send("call", confirm.count, confirm.revision)}>{t("confirmCall", { from: confirm.from, to: confirm.from + confirm.count - 1 })}</button>
          {confirm.revision !== state?.revision && <p className="text-sm text-sun">{t("errors.callChanged")}</p>}
          <button type="button" className="btn-ghost" onClick={() => setConfirm(null)}>{t("cancel")}</button>
        </div>}
      </div>
      {n > 0 && !canCall && <p className="text-sm text-cream/75">{t("batchMax", { count: n })}</p>}
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-32 flex-1"><span className="label">{t("admitNumber")}</span>
          <input className="input" type="number" min={1} max={state?.calledThrough ?? 1} step={1} value={admit} onChange={(e) => setAdmit(e.target.value)} />
        </label>
        <button type="button" className="btn-ghost" disabled={disable || time.stopped || Number(admit) < 1 || Number(admit) > (state?.calledThrough ?? 0) || !Number.isInteger(Number(admit))} onClick={() => send("admit", Number(admit))}>{t("admit")}</button>
      </div>
      <p className="text-sm text-cream/75">{t("admitHint")}</p>
      {notice && <p role="status" className="font-semibold text-ok">{notice}</p>}
      {error && <p role="alert" className="font-semibold text-danger">{t.has(`errors.${error}`) ? t(`errors.${error}`) : t("errors.unavailable")}</p>}
    </section>

    <section className="card space-y-2 print:border-0">
      <h2 className="text-xl font-bold">{t("guest")}</h2>
      {qr && <img className="size-44 rounded-lg" width={176} height={176} src={qr} alt={t("guestQr")} />}
      <a className="link" href={guestUrl} target="_blank" rel="noopener noreferrer">{t("guestOpen")}</a>
      {!rehearsal && <p className="text-sm text-cream/75">{t("guestHelp")}</p>}
    </section>
  </div>;
}
