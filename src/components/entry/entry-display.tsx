"use client";

/* eslint-disable @next/next/no-img-element -- Maskottchen und QR sind lokale Assets */
import { useRef, useState, type RefObject } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { EntryState } from "@/lib/entry-state";
import { EntryClock, EntryTrack, useStopTimer } from "./entry-timer";
import { MonitorBar } from "./monitor-bar";
import { useEntryState } from "./use-entry-state";
import { useMonitorHost } from "./use-monitor";
import { activateEntrySound, rememberEntryNumber, useEntryWatch } from "./entry-alert";

export function EntryDisplay({ initial, statusUrl, screen, rehearsal, eventId, eventName, eventHref, guestQr, desk, preview = false }: {
  initial: EntryState | null; statusUrl: string; screen: boolean; rehearsal: boolean;
  desk: boolean; eventId: string; eventName: string; eventHref: string; guestQr?: string | null;
  /** Vorschau im Team-Menü: gleiches Bild, aber nicht der Monitor selbst */
  preview?: boolean;
}) {
  const t = useTranslations("Entry");
  const { state, offline, time } = useEntryState(initial, statusUrl, screen ? 2300 : 6500, screen && !preview);
  const stage = useRef<HTMLElement>(null);
  const watch = useEntryWatch();
  const [number, setNumber] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const input = number ?? (watch?.event === eventId && (watch.desk === true) === desk ? String(watch.number) : "");
  const own = /^\d{1,9}$/.test(input) && Number(input) > 0 ? Number(input) : null;
  const mode = offline ? "offline" : !state ? "notStarted" : state.closed ? "closed" : time.stopped ? "stop" : state.hasQueue && !state.calledThrough ? "byNumber" : "open";
  const moving = !!state && !offline && time.stopped && !time.manual;
  const { seconds, change, progress, hue } = useStopTimer(moving, time.seconds, state);
  const urgent = mode === "stop";
  const called = !!state && state.calledThrough > 0;
  let call: string | null = null;
  if (desk && state?.cashManaged && mode === "open") {
    call = state.cashCurrent ? t("deskSingleCall",{number:state.cashCurrent}) : t("waitCall");
  } else if ((mode === "open" || mode === "byNumber") && state?.hasQueue) {
    call = called ? t(desk ? "deskActiveCall" : "activeCall", { from: state.lastCallFrom, to: state.calledThrough }) : t("waitCall");
  }
  const guestHint = desk && state?.cashManaged && !offline && own
    ? (state.closed ? t("deskQueueWhileClosed") : own===state.cashCurrent ? t("deskYourTurn") : t("yourWait"))
    : !offline && state && !state.closed && own
    ? time.stopped ? t("waitPaused") : own <= state.calledThrough ? t(desk ? "deskYourTurn" : "yourTurn") : t("yourWait")
    : null;

  const section = <section ref={stage} onClick={screen && !preview ? () => { if (!document.fullscreenElement) void stage.current?.requestFullscreen({ navigationUI: "hide" }).catch(() => {}); } : undefined} className={screen ? "tc-stage tc-entry tc-entry-screen" : "tc-entry tc-entry-mobile card"} data-mode={mode}>
    <p className="tc-entry-brand">TRACACON{rehearsal && ` · ${t("practiceBadge")}`}</p>
    <p className="tc-entry-event">{eventName}{desk && ` · ${t("desk")}`}</p>
    <h1 className="tc-entry-status" key={mode} aria-live="polite">{t(desk && (mode === "open" || mode === "byNumber" || mode === "stop") ? `deskMode.${mode}` : mode)}</h1>
    {mode === "stop" && time.manual && <p className="tc-entry-call">{t("holdGuest")}</p>}
    {moving && <>
      <p className="tc-entry-caption">{t("estimated")}</p>
      <EntryClock seconds={seconds} change={change} hue={hue} revision={state.revision} />
    </>}
    {!offline && !time.manual && state?.stopUntil && <EntryTrack progress={progress} finished={seconds === 0} />}
    {mode === "closed" && <p className="tc-entry-call">{t(desk ? (state?.cashManaged ? "deskQueueWhileClosed" : "deskClosedCopy") : "closedCopy")}</p>}
    {!desk && (mode==="open" || mode==="byNumber") && !!state?.paidCalling?.length &&
      <p className="tc-entry-call" aria-live="polite">{t("paidCalling",{numbers:state.paidCalling.join(", ")})}</p>}
    {call && <p className="tc-entry-call" key={state?.calledThrough} aria-live="polite">{call}</p>}
    {!offline && !time.stopped && called && state && !state.closed && <p className="tc-entry-caption">
      {!call && `${t("previousBatch", { from: state.lastCallFrom, to: state.calledThrough })} · `}
      {t("calledThrough", { number: state.calledThrough })}
    </p>}
    {offline && <p className="tc-entry-caption">{t("askTeam")}</p>}
    {screen && urgent && <p className="tc-entry-caption">{t(desk ? "deskNumberDesk" : "numberDesk")}</p>}
    {screen && guestQr && <div className="tc-entry-qr"><img src={guestQr} width={110} height={110} alt={t("guestQr")} /><span>{t("guestScan")}</span></div>}
    {!screen && !offline && state && (!state.closed || desk && state.cashManaged) && (urgent || state.cashManaged || state.hasQueue || called) && <div className="space-y-2 text-center">
      <label className="block"><span className="label">{t("myNumber")}</span>
        <input className="input mx-auto max-w-44 text-center" type="text" inputMode="numeric" maxLength={9}
          value={input} onChange={(e) => { setNumber(e.target.value.replace(/\D/g, "")); setMessage(""); }} />
      </label>
      {!rehearsal && <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-primary" disabled={own === null} onClick={() => {
          if (own !== null) setMessage(rememberEntryNumber(eventId, own, desk) ? t("watchSaved") : t("watchUnavailable"));
        }}>{t("watch")}</button>
        <button type="button" className="btn-ghost" onClick={async () => setMessage(await activateEntrySound() ? t("soundOn") : t("soundOff"))}>{t("sound")}</button>
      </div>}
      {message && <p role="status">{message}</p>}
      {guestHint && <p role="status" className="font-bold">{guestHint}</p>}
      <p className="text-sm">{t(desk ? "deskGuestHelp" : "guestHelp")}</p>
    </div>}
    {!screen && <Link className="btn-ghost inline-flex" href={eventHref}>{t("eventLink")}</Link>}
  </section>;
  return screen && !preview ? <>{section}<DeskHost event={eventId} probe={rehearsal} offline={offline} stage={stage} /></> : section;
}

function DeskHost({ event, probe, offline, stage }: { event: string; probe: boolean; offline: boolean; stage: RefObject<HTMLElement | null> }) {
  const { fullscreen } = useMonitorHost("kasse", () => stage.current, { event, probe, offline, sound: "off" });
  return <MonitorBar fullscreen={fullscreen} />;
}
