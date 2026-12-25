"use client";

/* eslint-disable @next/next/no-img-element -- Figuren, Kulisse und QR sind lokale Bilder */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useTranslations } from "next-intl";
import type { EntryState } from "@/lib/entry-state";
import { EntryClock, EntryTrack, useStopTimer } from "./entry-timer";
import { MonitorBar } from "./monitor-bar";
import { Bulbs, Mascot, ParkBackdrop, useLost, useWakeLock } from "./park-stage";
import { useEntryState } from "./use-entry-state";
import { useMonitorHost } from "./use-monitor";

type Live = Pick<ReturnType<typeof useEntryState>, "state" | "offline" | "time">;
export type DeskSetup = { eventId: string; eventName: string; rehearsal: boolean; guestQr: string | null };

/** Besuchermonitor an der Tageskasse. Gesteuert wird er im Team-Menü. */
export function DeskScreen({ setup, initial, statusUrl }: { setup: DeskSetup; initial: EntryState | null; statusUrl: string }) {
  const stage = useRef<HTMLDivElement>(null);
  const live = useEntryState(initial, statusUrl, 2300, true);
  const { full, fullscreen } = useMonitorHost("kasse", () => stage.current, { event: setup.eventId, probe: setup.rehearsal, sound: "off", offline: live.offline });
  useWakeLock();
  return <div className="tc-park-page">
    <div className="tc-park" ref={stage} onClick={() => { if (!full) void fullscreen(); }}><DeskStage setup={setup} live={live} /></div>
    <MonitorBar fullscreen={fullscreen} />
  </div>;
}

/** Das Bild selbst, gleich für Monitor und Vorschau: Kulisse wie am Eingang, Texte und Farbe der Kasse. */
export function DeskStage({ setup, live: { state, offline, time } }: { setup: DeskSetup; live: Live }) {
  const t = useTranslations("DeskScreen");
  const entry = useTranslations("Entry");
  const park = useTranslations("Park");
  const lost = useLost(offline);
  const [talk, setTalk] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTalk((n) => n + 1), 8000);
    return () => clearInterval(timer);
  }, []);

  // Eine Nummer gilt erst nach dem Einlass als erledigt. Wurde schon aufgerufen und steht niemand an, ist die Kasse frei.
  const mode = lost ? "check" : !state ? "before" : state.closed ? "closed" : time.stopped ? "stop"
    : state.cashManaged ? state.cashCurrent ? "customer" : state.hasQueue && !state.calledThrough ? "wait" : "open"
    : state.hasQueue ? state.calledThrough ? "call" : "wait" : "open";
  const timer = useStopTimer(mode === "stop" && !time.manual, time.seconds, state);
  const open = mode === "open" || mode === "customer" || mode === "wait" || mode === "call";
  const kind = open ? "open" : mode === "stop" ? "pause" : mode;
  const title = mode === "customer" ? t("title.customer", { number: state!.cashCurrent! })
    : mode === "call" ? state!.lastCallFrom === state!.calledThrough ? park("numberOne", { number: state!.calledThrough }) : park("numberRange", { from: state!.lastCallFrom, to: state!.calledThrough })
    : t(`title.${mode}`);
  const sub = mode === "closed" && state?.cashManaged ? t("sub.closedQueue") : mode === "open" && state?.hasQueue ? t("sub.openQueue") : t(`sub.${mode}`);
  const qr = setup.guestQr && (mode === "stop" || open && state?.hasQueue) ? setup.guestQr : null;
  const pose = mode === "stop" || mode === "check" ? "stop" : mode === "before" || mode === "closed" ? "wave" : mode === "customer" || mode === "call" || talk % 3 === 2 ? "joy" : "cards";
  const lines = t.raw(`bubble.${open ? "open" : mode === "stop" || mode === "check" ? "stop" : mode}`) as string[];
  const clock = mode === "stop" && !time.manual;

  return <div className="tc-park-stage tc-desk" data-kind={kind} data-mode={mode} data-curtain={!open} data-wide={!qr} data-stop={clock} data-qr={!!qr} style={{ "--wall": "#ff9ec4" } as CSSProperties}>
    <ParkBackdrop />
    <div className="tc-park-bar"><img src="/tracacon-wortmarke.webp" alt="Tracacon" /><span>{setup.rehearsal ? park("practice") : setup.eventName}</span><b>{entry("desk")}</b></div>
    <div className="tc-park-board">
      <Bulbs />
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
    {qr && <div className="tc-park-qr"><img src={qr} alt={entry("guestQr")} /><span>{entry("guestScan")}</span></div>}
    {pose !== "cards" && <div className="tc-park-bubble">{lines[talk % lines.length]}</div>}
    <img className="tc-park-gengar" src="/park/gengar.webp" alt="" data-on={mode === "stop"} />
    {!qr && <img className="tc-park-pika" src="/park/pika.webp" alt="" />}
    <Mascot pose={pose} />
    <p className="tc-desk-strip">{t(open || mode === "before" ? "strip" : "stripPause")}</p>
  </div>;
}
