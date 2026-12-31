"use client";

/* eslint-disable @next/next/no-img-element -- Figuren und QR sind lokale Bilder */
import { useRef } from "react";
import { useTranslations } from "next-intl";
import type { EntryState } from "@/lib/entry-state";
import { EntryClock, EntryTrack, useStopTimer } from "./entry-timer";
import { MonitorBar } from "./monitor-bar";
import { ParkFriends } from "./park-friends";
import { useLost, useWakeLock } from "./park-stage";
import { useEntryState } from "./use-entry-state";
import { useMonitorHost, useMonitorSettings, useMonitorClock } from "./use-monitor";
import { activeDeskNotice } from "@/lib/monitor-link";

type Live = Pick<ReturnType<typeof useEntryState>, "state" | "offline" | "time">;
export type DeskSetup = { eventId: string; eventName: string; rehearsal: boolean; guestQr: string | null; digitalWait?: boolean; issueWindow?: { starts: number; ends: number } };

/** Besuchermonitor an der Tageskasse. Gesteuert wird er im Team-Menü. */
export function DeskScreen({ setup, initial, statusUrl }: { setup: DeskSetup; initial: EntryState | null; statusUrl: string }) {
  const stage = useRef<HTMLDivElement>(null);
  const live = useEntryState(initial, statusUrl, 2300, true);
  const { full, fullscreen } = useMonitorHost("kasse", () => stage.current, { event: setup.eventId, probe: setup.rehearsal, sound: "off", offline: live.offline });
  const notice = useMonitorSettings();
  const now=useMonitorClock();
  useWakeLock();
  return <div className="tc-park-page">
    <div className="tc-park" ref={stage} onClick={() => { if (!full) void fullscreen(); }}><DeskStage setup={setup} live={live} queueNotice={activeDeskNotice(notice, setup.eventId, setup.rehearsal, now)} now={now} /></div>
    <MonitorBar fullscreen={fullscreen} />
  </div>;
}

/** Das Bild selbst, gleich für Monitor und Vorschau: Aufbau wie am Eingang, Texte der Kasse. */
export function DeskStage({ setup, live: { state, offline, time }, queueNotice=false, now=0 }: { setup: DeskSetup; live: Live; queueNotice?: boolean; now?: number }) {
  const t = useTranslations("DeskScreen");
  const wait = useTranslations("DeskWait");
  const entry = useTranslations("Entry");
  const park = useTranslations("Park");
  const lost = useLost(offline);
  // Eine Nummer gilt erst nach dem Einlass als erledigt. Wurde schon aufgerufen und steht niemand an, ist die Kasse frei.
  const inWindow=setup.rehearsal || !!setup.issueWindow && now>=setup.issueWindow.starts && now<setup.issueWindow.ends;
  const issuing=queueNotice && !offline && inWindow && (!state || state.closed===true);
  const mode = lost ? "check" : issuing ? "issuing" : !state ? "before" : state.closed ? "closed" : time.stopped ? "stop"
    : state.cashManaged ? state.cashCurrent ? "customer" : state.hasQueue && !state.calledThrough ? "wait" : "open"
    : state.hasQueue ? state.calledThrough ? "call" : "wait" : "open";
  const timer = useStopTimer(mode === "stop" && !time.manual, time.seconds, state);
  const open = mode === "open" || mode === "customer" || mode === "wait" || mode === "call";
  const kind = open ? "open" : mode === "stop" ? "pause" : mode;
  const title = mode === "customer" ? t("title.customer", { number: state!.cashCurrent! })
    : mode === "call" ? state!.lastCallFrom === state!.calledThrough ? t("numberOne", { number: state!.calledThrough }) : t("numberRange", { from: state!.lastCallFrom, to: state!.calledThrough })
    : t(`title.${mode}`);
  const sub = mode === "open" && state?.hasQueue ? t("sub.openQueue") : t(`sub.${mode}`);
  // Der öffentliche Status-QR bleibt unabhängig von Kassenstatus und digitalem Warteplatz sichtbar.
  const qr = setup.guestQr;
  const clock = mode === "stop" && !time.manual;

  return <div className="tc-park-stage tc-desk" data-kind={kind} data-mode={mode} data-stop={clock} data-qr={!!qr}>
    <div className="tc-park-bar"><img src="/tracacon-wortmarke.webp" alt="Tracacon" /><span>{setup.rehearsal ? park("practice") : setup.eventName}</span><b>{entry("desk")}</b></div>
    <div className="tc-park-board">
      <div key={`${mode}${title}`} aria-live={clock ? "off" : "polite"}>
        <p className="tc-park-head">{t(`head.${mode}`)}</p><h1>{title}</h1>
        {clock && <>
          <p className="tc-park-guess">{entry("estimated")}</p>
          <EntryClock seconds={timer.seconds} change={timer.change} hue={timer.hue} revision={state?.revision} />
          <EntryTrack progress={timer.progress} finished={timer.seconds === 0} mascot="/park/pika.webp" />
        </>}
        <p className="tc-park-sub">{sub}</p>
      </div>
    </div>
    {qr && <div className="tc-park-qr"><img src={qr} alt={entry("guestQr")} /><span>{setup.digitalWait ? wait("monitorQr") : wait("monitorStatusQr")}</span></div>}
    <ParkFriends eventId={setup.eventId} />
    <p className="tc-park-strip">{t(mode === "issuing" ? "stripIssuing" : open || mode === "before" ? "strip" : "stripPause")}</p>
  </div>;
}
