"use client";

/* eslint-disable @next/next/no-img-element -- Figuren und QR sind lokale Bilder */
import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import type { EntryState } from "@/lib/entry-state";
import { EntryClock, EntryTrack, useStopTimer } from "./entry-timer";
import { MonitorBar } from "./monitor-bar";
import { Figure, useLost, useWakeLock, type FigureName } from "./park-stage";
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

/** Das Bild selbst, gleich für Monitor und Vorschau: Aufbau wie am Eingang, Texte und Figuren der Kasse. */
export function DeskStage({ setup, live: { state, offline, time } }: { setup: DeskSetup; live: Live }) {
  const t = useTranslations("DeskScreen");
  const entry = useTranslations("Entry");
  const park = useTranslations("Park");
  const lost = useLost(offline);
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
  const figure: FigureName = mode === "customer" || mode === "call" ? "comic-zeigt" : mode === "open" ? "comic-ticket" : mode === "wait" ? "axo-handy"
    : mode === "stop" ? "comic-kaffee" : mode === "check" ? "comic-uhr" : "axo-winkt";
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
    {qr && <div className="tc-park-qr"><img src={qr} alt={entry("guestQr")} /><span>{entry("guestScan")}</span></div>}
    <Figure name={figure} />
    <p className="tc-park-strip">{t(open || mode === "before" ? "strip" : "stripPause")}</p>
  </div>;
}
