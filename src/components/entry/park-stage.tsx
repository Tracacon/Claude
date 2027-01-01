"use client";

/* eslint-disable @next/next/no-img-element -- Logo und QR sind lokale Bilder in fester Größe */
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { DeskHandoffDisplay } from "@/lib/desk-handoff-display";
import {entryRange} from "@/lib/entry-wait";
import type { EntryState } from "@/lib/entry-state";
import "@fontsource-variable/montserrat/wght-italic.css";
import { activeShift, monitorChannel, saveMonitorSettings, type MonitorMessage } from "@/lib/monitor-link";
import { PARK_BIG, parkClock, parkConfirmed, parkCountdown, PARK_GRACE, parkNumbers, parkScene, parkSeconds, PARK_SOON, parkSteps, type ParkPhase, type ParkScene, type ParkTimes } from "@/lib/park-monitor";
import { EntryClock, EntryTrack, useStopTimer } from "./entry-timer";
import { ParkFriends } from "./park-friends";
import type { useEntryState } from "./use-entry-state";
import { useMonitorSettings } from "./use-monitor";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export type ParkSetup = {
  eventId: string; eventName: string; timeZone: string; firstDay: string; lastDay: string; dayLabel: string;
  times: ParkTimes | null; rehearsal: boolean; guestQr: string | null; watchQr?:string|null;
};
type Live = Pick<ReturnType<typeof useEntryState>, "state" | "offline" | "time">;

/** Welches Bild gerade gilt. Monitor und Vorschau im Menü rechnen hier dasselbe. */
export function useParkScene({ eventId, times: initialTimes, timeZone, firstDay, lastDay, rehearsal }: ParkSetup, { state, offline, time }: Live) {
  const { times, now } = useParkClock(eventId, initialTimes);
  const lost = useLost(offline);
  const settings = useMonitorSettings();
  // Probe: die Uhr lässt sich im Menü verstellen und läuft von dort weiter.
  const shift = rehearsal && now !== null ? activeShift(settings, eventId, now) : null;
  const scene = useMemo(() => {
    if (now === null) return null;
    const clock = parkClock(now, timeZone);
    let seconds = clock.seconds + (shift ?? 0);
    // Probe außerhalb der Messezeit: gleich mitten im Einlass beginnen, sonst wäre nur die Verabschiedung zu sehen.
    if (rehearsal && shift === null && times && (seconds < parkSteps(times)[0].at || seconds >= parkSeconds(times.ends))) seconds = parkSeconds(times.regular) + 60 + seconds % 600;
    const offset = rehearsal ? 0 : clock.date < firstDay ? -1 : clock.date > lastDay ? 1 : 0;
    return { seconds, ...parkConfirmed(parkScene(times, seconds, { hold: !!state && time.stopped, closed: state?.closed === true, live: !!state, numbers: parkNumbers(state) }, offset), offline, lost) };
  }, [now, timeZone, shift, rehearsal, firstDay, lastDay, times, state, time.stopped, offline, lost]);
  const jump = (target: number | null) => {
    if (now !== null) saveMonitorSettings({ shift: target === null ? null : { event: eventId, seconds: target - parkClock(now, timeZone).seconds, at: now } });
  };
  return { scene, times, shift, jump };
}

export function ParkStage({ eventId, scene, times, eventName, dayLabel, rehearsal, state, time, guestQr, party, desk = null, handoff=null,watchQr=null,publicView=false }: {
  eventId: string;
  scene: ParkScene & { seconds: number }; times: ParkTimes | null; eventName: string; dayLabel: string; rehearsal: boolean;
  state: EntryState | null; time: ReturnType<typeof useEntryState>["time"]; guestQr: string | null; party: number;
  /** Tageskasse hat gerade geöffnet oder geschlossen */
  desk?: "open" | "closed" | null; handoff?:DeskHandoffDisplay|null; watchQr?:string|null;publicView?:boolean;
}) {
  const t = useTranslations("Park");
  const ew=useTranslations("EntryWait");
  const entry = useTranslations("Entry");
  const { kind, phase, next } = scene;
  const phaseLabel = (key: ParkPhase) => times?.late16 && (key === "late" || key === "late16")
    ? t("phaseTimed", { time: key === "late16" ? times.late16 : times.late ?? "" })
    : t(`phase.${key}`);
  const counting = kind === "countdown";
  // Vor der ersten Öffnung: ab einer Stunde vorher große Uhr, ab zehn Minuten bildschirmfüllend
  const soon = kind === "before" && !!next && scene.left <= PARK_SOON;
  const big = soon && scene.left <= PARK_BIG;
  const reason = kind === "pause" ? state?.pauseReason ?? null : null;
  const clock = parkClockText(scene.seconds);

  // Wartenummern und Einlassstopp vom Team
  const numbers = kind === "open" ? parkNumbers(state) : null;
  const stop = kind === "pause" && !time.manual;
  const timer = useStopTimer(stop, time.seconds, state);

  let head: string, title: string, sub: string, extra: string | null = null;
  if (kind === "open") {
    head = phase === "late" && times?.late16 ? t("head.lateFirst") : phase ? t(`head.${phase}`) : t("head.open");
    title = phase ? phaseLabel(phase) : t("title.open");
    sub = phase === "late" && times?.late16 ? t("lateFirstHint", { time: times.late ?? "", next: times.late16 })
      : phase === "late16" && times?.late16 ? t("late16Hint", { time: times.late16 })
      : phase ? t(`sub.${phase}`) : t("sub.open");
    if (numbers && state) {
      head = phase ? phaseLabel(phase) : t("title.open");
      title = numbers === "wait" ? t("numbersTitle") : state.lastCallFrom === state.calledThrough
        ? t("numberOne", { number: state.calledThrough }) : t("numberRange", { from: state.lastCallFrom, to: state.calledThrough });
      sub = numbers === "wait" ? t("numbersWait") : t("numbersGo");
    }
    if (state?.paidCalling?.length) extra = entry("paidCalling", { numbers: state.paidCalling.join(", ") });
    else if (!numbers && state && state.calledThrough > 0) extra = entry("calledThrough", { number: state.calledThrough });
  } else {
    head = t(`head.${stop ? "stop" : kind}`);
    title = t(`title.${kind}`);
    sub = kind === "soon" ? t("sub.soon", { day: dayLabel }) : t(`sub.${stop ? "stop" : kind}`);
    if (reason) {
      head = t(`reason.${reason}.head`);
      sub = t(`reason.${reason}.sub`);
      // Mit Uhr kein Zusatz mehr: Der QR-Code daneben führt zur Wartenummer, sonst passt die Uhr nicht.
    }
    if (soon && next) { head = t("soonHead"); title = t("opensIn", { phase: phaseLabel(next.key) }); }
  }

  // Karte rechts: nächste Öffnung oder Schluss des Tages, darunter der QR-Code für die eigene Wartenummer
  const card: [string, string, string] | null = soon || kind !== "before" && kind !== "open" ? null : next
    ? [t("cardNext", { phase: phaseLabel(next.key) }), parkCountdown(scene.left), t("cardAt", { time: parkClockText(next.at) })]
    : times ? [t("cardEnds"), times.ends, t("clock")] : null;
  const personal=handoff&&state&&!state.closed&&kind!=="over"&&kind!=="check"&&state.calledThrough<handoff.number?handoff:null;
  if(personal){head=ew("head");title=entryRange(personal.number,personal.to??personal.number);sub=ew("scanNow");extra=null;}
  const watching=!!watchQr&&!personal&&kind!=="over"&&kind!=="check";
  const qr = personal?.qr??(watching?watchQr:null)??(guestQr && (kind === "pause" || kind === "open" && state?.hasQueue) ? guestQr : null);

  return <div className="tc-park-stage" data-kind={kind} data-card={!!card} data-stop={stop} data-qr={!!qr} data-soon={soon}>
    <div className="tc-park-bar"><img src="/tracacon-wortmarke.webp" alt="Tracacon" /><span>{rehearsal ? t("practice") : eventName}</span><b data-testid="park-clock">{clock} {t("clock")}</b></div>

    {!personal&&(counting || big) && next ? <div className="tc-park-last" role="timer" data-long={big && !counting}>
      <p>{t("opensIn", { phase: phaseLabel(next.key) })}</p><b key={counting ? scene.left : undefined}>{counting ? scene.left : parkCountdown(scene.left)}</b>
    </div> : <>
      <div className="tc-park-board">
        <div key={`${kind}${phase}${numbers ?? ""}${numbers ? state?.calledThrough : ""}`} aria-live={stop ? "off" : "polite"}>
          <p className="tc-park-head">{head}</p><h1 data-long={numbers === "wait" || !!extra}>{title}</h1>
          {stop && <>
            <p className="tc-park-guess">{entry("estimated")}</p>
            <EntryClock seconds={timer.seconds} change={timer.change} hue={timer.hue} revision={state?.revision} />
            <EntryTrack progress={timer.progress} finished={timer.seconds === 0} mascot="/park/pika.webp" />
          </>}
          {soon && <b className="tc-park-soon" role="timer">{parkCountdown(scene.left)}</b>}
          <p className="tc-park-sub">{sub}</p>
          {extra && <p className="tc-park-extra">{extra}</p>}
          {kind === "before" && <ul className="tc-park-tips" aria-label={t("tipsTitle")}>
            {times?.early && <li>{t("tips.early")}</li>}<li>{t("tips.app")}</li>
          </ul>}
        </div>
      </div>
      {card && <div className="tc-park-card"><span>{card[0]}</span><b data-long={card[1].length > 7 ? "2" : card[1].length > 5 ? "1" : undefined}>{card[1]}</b><i>{card[2]}</i></div>}
    </>}
    {qr && <div className="tc-park-qr"><img src={qr} alt={watching?t("watchQr"):entry("guestQr")} /><span>{personal?ew("qr"):watching?t("watchQr"):entry("guestScan")}</span></div>}
    <ParkFriends eventId={eventId} publicView={publicView} />
    {desk ? <p className="tc-park-notice" role="status" data-kind={desk}><b>{t(`desk.${desk}`)}</b><span>{t(`desk.${desk}Sub`)}</span></p>
      : times ? <ParkTrack times={times} scene={scene} /> : <p className="tc-park-strip">Trade · Card · Convention</p>}
    {kind === "open" && <Confetti key={party} party={party} />}
  </div>;
}

const parkClockText = (seconds: number) => {
  const s = ((seconds % 86400) + 86400) % 86400;
  return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}`;
};

/** Tagesablauf: Der Balken wächst vom ersten Einlass bis zum Ende. */
function ParkTrack({ times, scene }: { times: ParkTimes; scene: ParkScene }) {
  const t = useTranslations("Park");
  const steps = parkSteps(times);
  const end = parkSeconds(times.ends);
  const place = (at: number) => (at - steps[0].at) / (end - steps[0].at) * 100;
  const reached = scene.kind === "over" ? steps.length - 1 : steps.findIndex((s) => s.key === scene.phase);
  // Liegen zwei Zeiten eng beieinander, rücken die Beschriftungen auseinander.
  const labels: number[] = [];
  for (const s of steps) labels.push(Math.max(place(s.at), labels.length ? labels[labels.length - 1] + 14 : 0));
  return <div className="tc-park-track">
    <div className="tc-park-rail"><i style={{ width: `${100 * scene.day}%` }} />{steps.slice(1).map((s) => <b key={s.key} style={{ left: `${place(s.at)}%` }} />)}</div>
    <div className="tc-park-labels">
      {steps.map((s, i) => <div key={s.key} data-on={scene.kind !== "over" && i === reached} style={{ left: `${labels[i]}%` }}><b>{parkClockText(s.at)}</b>{t(`phase.${s.key === "late16" ? "late" : s.key}`)}</div>)}
      <div className="tc-park-end"><b>{times.ends}</b>{t("end")}</div>
    </div>
  </div>;
}

function Confetti({ party }: { party: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext("2d");
    if (!party || !el || !g || reduced()) return;
    const w = el.width = el.clientWidth;
    const h = el.height = el.clientHeight;
    const colors = ["#5ce5e9", "#5ce5e9", "#ff8fb8", "#f6c430"];
    const bits = Array.from({ length: 110 }, (_, i) => {
      const side = i % 2 ? 1 : -1;
      return { x: side > 0 ? 0 : 1, y: 0.75, u: side * (0.12 + Math.random() * 0.6), v: -0.5 - Math.random() * 0.85, r: Math.random() * 6, spin: Math.random() * 8 - 4, c: colors[i % 4] };
    });
    let last = performance.now(), age = 0, frame = 0;
    const draw = (now: number) => {
      const d = Math.min(0.1, (now - last) / 1000);
      last = now;
      age += d;
      g.clearRect(0, 0, w, h);
      if (age > 4.5) return;
      g.strokeStyle = "#120d17";
      g.lineWidth = w / 700;
      for (const b of bits) {
        b.v += d * 0.95; b.u *= 1 - d * 0.7; b.x += b.u * d; b.y += b.v * d; b.r += b.spin * d;
        g.save();
        g.translate(b.x * w, b.y * h);
        g.rotate(Math.round(b.r * 3) / 3);
        const cw = w * 0.018, ch = w * 0.025;
        g.fillStyle = "#fffdf8";
        g.fillRect(-cw / 2, -ch / 2, cw, ch);
        g.strokeRect(-cw / 2, -ch / 2, cw, ch);
        g.fillStyle = b.c;
        g.fillRect(-cw * 0.36, -ch * 0.38, cw * 0.72, ch * 0.76);
        g.restore();
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [party]);
  return <canvas ref={canvas} className="tc-park-confetti" aria-hidden="true" />;
}

/** Uhr nach dem Server und Einlasszeiten; geänderte Zeiten kommen sofort oder binnen einer halben Minute an. */
function useParkClock(eventId: string, initialTimes: ParkTimes | null) {
  const [times, setTimes] = useState(initialTimes);
  const [now, setNow] = useState<number | null>(null);
  const offset = useRef(0);
  useEffect(() => {
    let running = true;
    async function load() {
      const sent = Date.now();
      try {
        const response = await fetch(`/api/einlass/${eventId}/zeiten`, { cache: "no-store", signal: AbortSignal.timeout(6000) });
        if (!response.ok) return;
        const data = await response.json() as { times: ParkTimes | null; now: number };
        if (!running) return;
        const received = Date.now();
        offset.current = data.now - (sent + received) / 2;
        setTimes(data.times);
      } catch { /* Ohne Verbindung läuft die Uhr mit dem letzten Stand weiter. */ }
    }
    const tick = setInterval(() => setNow(Date.now() + offset.current), 200);
    const refresh = setInterval(load, 25_000);
    // Im Menü gespeicherte Zeiten sofort übernehmen
    const channel = monitorChannel();
    if (channel) channel.onmessage = ({ data }: MessageEvent<MonitorMessage>) => { if (data.type === "times" && data.event === eventId) void load(); };
    void load();
    return () => { running = false; clearInterval(tick); clearInterval(refresh); channel?.close(); };
  }, [eventId]);
  return { times, now };
}

export function useLost(offline: boolean) {
  const [lost, setLost] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLost(offline), offline ? PARK_GRACE * 1000 : 0);
    return () => clearTimeout(timer);
  }, [offline]);
  return lost;
}

/** Bildschirm wach halten, soweit das Gerät es erlaubt */
export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let running = true;
    async function hold() {
      if (document.hidden || !("wakeLock" in navigator)) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (running) lock = next; else void next.release();
      } catch { /* zum Beispiel im Energiesparmodus */ }
    }
    void hold();
    document.addEventListener("visibilitychange", hold);
    return () => { running = false; document.removeEventListener("visibilitychange", hold); void lock?.release().catch(() => {}); };
  }, []);
}
