"use client";

/* eslint-disable @next/next/no-img-element -- Maskottchen und QR sind lokale Assets */
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { StageDisplay } from "@/components/event-pass/stage-display";
import { entryProgress, printTime, rollEntrySeconds, type EntryState } from "@/lib/entry-state";
import { useEntryState } from "./use-entry-state";
import { activateEntrySound, rememberEntryNumber, useEntryWatch } from "./entry-alert";

export function EntryDisplay({ initial, statusUrl, screen, rehearsal, eventId, eventName, eventHref, guestQr, desk }: {
  initial: EntryState | null; statusUrl: string; screen: boolean; rehearsal: boolean;
  desk: boolean; eventId: string; eventName: string; eventHref: string; guestQr?: string | null;
}) {
  const t = useTranslations("Entry");
  const controls = useTranslations("EventPass");
  const { state, offline, time } = useEntryState(initial, statusUrl, screen ? 2300 : 6500);
  const stage = useRef<HTMLElement>(null);
  const watch = useEntryWatch();
  const [number, setNumber] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const input = number ?? (watch?.event === eventId && (watch.desk === true) === desk ? String(watch.number) : "");
  const own = /^\d{1,9}$/.test(input) && Number(input) > 0 ? Number(input) : null;
  const mode = offline ? "offline" : !state ? "notStarted" : state.closed ? "closed" : time.stopped ? "stop" : state.hasQueue && !state.calledThrough ? "byNumber" : "open";
  const moving = !!state && !offline && time.stopped && !time.manual;
  const { seconds, change } = useRollingTimer(moving, time.seconds, state);
  const { progress, hue } = entryProgress(seconds, state?.initialSeconds ?? 0);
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

  return <section ref={stage} className={screen ? "tc-stage tc-entry tc-entry-screen" : "tc-entry tc-entry-mobile card"} data-mode={mode}>
    <p className="tc-entry-brand">TRACACON{rehearsal && ` · ${t("practiceBadge")}`}</p>
    <p className="tc-entry-event">{eventName}{desk && ` · ${t("desk")}`}</p>
    <h1 className="tc-entry-status" key={mode} aria-live="polite">{t(desk && (mode === "open" || mode === "byNumber" || mode === "stop") ? `deskMode.${mode}` : mode)}</h1>
    {mode === "stop" && time.manual && <p className="tc-entry-call">{t("holdGuest")}</p>}
    {moving && <>
      <p className="tc-entry-caption">{t("estimated")}</p>
      <div className="tc-entry-clock-slot">
        <p className={change !== null ? "tc-entry-clock tc-entry-clock-adjusting" : "tc-entry-clock"}
          data-testid="entry-timer" role="timer" style={{ "--entry-hue": hue } as CSSProperties}>{printTime(seconds)}</p>
        {change !== null && <span key={state.revision} className={`tc-entry-delta ${change < 0 ? "tc-entry-delta-short" : "tc-entry-delta-long"}`} role="status">
          {change < 0 ? "−" : "+"}{Math.abs(change)} {t("min")}
        </span>}
      </div>
    </>}
    {!offline && !time.manual && state?.stopUntil && <div className="tc-entry-track" aria-hidden="true" data-finished={seconds === 0}
        style={{ "--entry-progress": `${progress * 100}%` } as CSSProperties}>
        <span className="tc-entry-track-rail"><span className="tc-entry-track-fill" /></span>
        <svg className="tc-entry-door" viewBox="0 0 32 36" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 33h24M7 33V4h18v29M11 33V8l10 3v19l-10 3zM17.5 20h.1" />
        </svg>
        <img className="tc-entry-mascot" src="/tracacon-axolotl.webp" alt="" />
      </div>}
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
    {screen && <StageDisplay getStage={() => stage.current} copy={{
      find: controls("stageFindScreen"), current: controls("stageCurrentScreen"), hint: controls("stageScreenHint"),
      unsupported: controls("stageScreenUnsupported"), unavailable: controls("stageFullscreenUnavailable"),
      screen: controls("stageScreen"), main: controls("stageMainScreen"), exitHint: controls("stageExitHint"),
    }} />}
  </section>;
}

function useRollingTimer(active: boolean, actualSeconds: number, state: EntryState | null) {
  const revision = state?.revision;
  const end = state?.stopUntil;
  const minutes = state?.adjustmentMinutes;
  const [animation, setAnimation] = useState<{ revision: number; end: string; seconds: number } | null>(null);
  const previous = useRef<{ revision: number | undefined; end: string | null | undefined; active: boolean }>({
    revision: undefined, end: undefined, active: false,
  });
  const visible = useRef(actualSeconds);
  const actual = useRef(actualSeconds);

  useLayoutEffect(() => { actual.current = actualSeconds; }, [actualSeconds]);
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { revision, end, active };
    if (!active || !before.active || revision === undefined || !end || !before.end ||
        revision === before.revision || end === before.end || !minutes) {
      setAnimation(null);
      return;
    }

    const target = { revision, end };
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const from = reduced ? actual.current : visible.current;
    const start = performance.now();
    const hold = reduced ? 0 : 510;
    const duration = reduced ? 0 : 1360;
    // Freeze the displayed digits before paint; otherwise the next poll flashes the target time first.
    setAnimation({ ...target, seconds: from });
    let frame = 0;
    function tick(now: number) {
      const elapsed = now - start;
      if (elapsed < hold + duration || reduced && elapsed < 950) {
        const seconds = reduced ? actual.current : rollEntrySeconds(from, actual.current, (elapsed - hold) / duration);
        setAnimation({ ...target, seconds });
        frame = requestAnimationFrame(tick);
      } else {
        setAnimation(null);
      }
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, revision, end, minutes]);

  const showing = active && animation !== null && animation.revision === revision && animation.end === end;
  const seconds = showing ? animation.seconds : actualSeconds;
  useLayoutEffect(() => { visible.current = seconds; }, [seconds]);
  return { seconds, change: showing ? (minutes ?? null) : null };
}
