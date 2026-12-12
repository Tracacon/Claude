"use client";

/* eslint-disable @next/next/no-img-element -- Maskottchen und QR sind lokale Assets */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { StageDisplay } from "@/components/event-pass/stage-display";
import { printTime, type EntryState } from "@/lib/entry-state";
import { useEntryState } from "./use-entry-state";
import { activateEntrySound, rememberEntryNumber, useEntryWatch } from "./entry-alert";

export function EntryDisplay({ initial, statusUrl, screen, rehearsal, eventId, eventName, eventHref, guestQr }: {
  initial: EntryState | null; statusUrl: string; screen: boolean; rehearsal: boolean;
  eventId: string; eventName: string; eventHref: string; guestQr?: string | null;
}) {
  const t = useTranslations("Entry");
  const controls = useTranslations("EventPass");
  const { state, offline, time } = useEntryState(initial, statusUrl, screen ? 2300 : 6500);
  const stage = useRef<HTMLElement>(null);
  const firstRevision = useRef<number | null>(null);
  const [change, setChange] = useState<{ revision: number; minutes: number } | null>(null);
  const watch = useEntryWatch();
  const [number, setNumber] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const input = number ?? (watch?.event === eventId ? String(watch.number) : "");
  const own = /^\d{1,9}$/.test(input) && Number(input) > 0 ? Number(input) : null;
  const revision = state?.revision;
  const mins = state?.adjustmentMinutes;

  useEffect(() => {
    if (offline || revision === undefined) return;
    if (firstRevision.current === null) {
      firstRevision.current = revision;
      return;
    }
    if (firstRevision.current === revision) return;
    firstRevision.current = revision;
    if (!mins) return;
    // Ein einmaliges Signal; kein erneuter Dauereffekt bei weiteren Polls.
    const show = setTimeout(() => setChange({ revision, minutes: mins }), 0);
    const hide = setTimeout(() => setChange(null), 4200);
    return () => { clearTimeout(show); clearTimeout(hide); };
  }, [offline, revision, mins]);

  const mode = offline ? "offline" : !state ? "notStarted" : time.stopped ? "stop" : state.hasQueue ? "byNumber" : "open";
  const moving = !!state && !offline && time.stopped;
  const urgent = mode === "stop";
  const called = !!state && state.calledThrough > 0;
  let call: string | null = null;
  if (!offline && !time.stopped && state?.hasQueue) {
    call = called ? t("activeCall", { from: state.lastCallFrom, to: state.calledThrough }) : t("waitCall");
  }
  const guestHint = !offline && state && own
    ? time.stopped ? t("waitPaused") : own <= state.calledThrough ? t("yourTurn") : t("yourWait")
    : null;

  return <section ref={stage} className={screen ? "tc-stage tc-entry tc-entry-screen" : "tc-entry tc-entry-mobile card"} data-mode={mode}>
    <p className="tc-entry-brand">TRACACON{rehearsal && ` · ${t("practiceBadge")}`}</p>
    <p className="tc-entry-event">{eventName}</p>
    <h1 className="tc-entry-status" key={mode} aria-live="polite">{t(mode)}</h1>
    {moving && <>
      <p className="tc-entry-caption">{t("estimated")}</p>
      <p className="tc-entry-clock" data-testid="entry-timer" role="timer" style={{ "--entry-hue": time.hue } as CSSProperties}>{printTime(time.seconds)}</p>
      <div className="tc-entry-track" aria-hidden="true" style={{ "--entry-progress": `${time.progress * 100}%` } as CSSProperties}>
        <span className="tc-entry-track-fill" />
        <img className="tc-entry-mascot" src="/tracacon-axolotl.webp" alt="" />
        <span className="tc-entry-door">▣</span>
      </div>
    </>}
    {change && !offline && change.revision === revision && <div key={change.revision} className={`tc-entry-delta ${change.minutes < 0 ? "tc-entry-delta-short" : "tc-entry-delta-long"}`} role="status">
      {change.minutes < 0 ? "−" : "+"}{Math.abs(change.minutes)} {t("min")}
    </div>}
    {call && <p className="tc-entry-call" key={state?.calledThrough} aria-live="polite">{call}</p>}
    {!offline && called && state && <p className="tc-entry-caption">
      {!call && `${t("previousBatch", { from: state.lastCallFrom, to: state.calledThrough })} · `}
      {t("calledThrough", { number: state.calledThrough })}
    </p>}
    {offline && <p className="tc-entry-caption">{t("askTeam")}</p>}
    {screen && urgent && <p className="tc-entry-caption">{t("numberDesk")}</p>}
    {screen && guestQr && <div className="tc-entry-qr"><img src={guestQr} width={110} height={110} alt={t("guestQr")} /><span>{t("guestScan")}</span></div>}
    {!screen && !offline && state && (urgent || state.hasQueue || called) && <div className="space-y-2 text-center">
      <label className="block"><span className="label">{t("myNumber")}</span>
        <input className="input mx-auto max-w-44 text-center" type="text" inputMode="numeric" maxLength={9}
          value={input} onChange={(e) => { setNumber(e.target.value.replace(/\D/g, "")); setMessage(""); }} />
      </label>
      {!rehearsal && <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-primary" disabled={own === null} onClick={() => {
          if (own !== null) setMessage(rememberEntryNumber(eventId, own) ? t("watchSaved") : t("watchUnavailable"));
        }}>{t("watch")}</button>
        <button type="button" className="btn-ghost" onClick={async () => setMessage(await activateEntrySound() ? t("soundOn") : t("soundOff"))}>{t("sound")}</button>
      </div>}
      {message && <p role="status">{message}</p>}
      {guestHint && <p role="status" className="font-bold">{guestHint}</p>}
      <p className="text-sm">{t("guestHelp")}</p>
    </div>}
    {!screen && <Link className="btn-ghost inline-flex" href={eventHref}>{t("eventLink")}</Link>}
    {screen && <StageDisplay getStage={() => stage.current} copy={{
      find: controls("stageFindScreen"), current: controls("stageCurrentScreen"), hint: controls("stageScreenHint"),
      unsupported: controls("stageScreenUnsupported"), unavailable: controls("stageFullscreenUnavailable"),
      screen: controls("stageScreen"), main: controls("stageMainScreen"), exitHint: controls("stageExitHint"),
    }} />}
  </section>;
}
