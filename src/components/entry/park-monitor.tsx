"use client";

/* eslint-disable @next/next/no-img-element -- Figuren und Kulisse sind lokale Dateien in fester Größe */
import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { StageDisplay } from "@/components/event-pass/stage-display";
import { entryCommand } from "@/lib/actions/entry";
import { ENTRY_MAX_CALL, type EntryAction, type EntryState } from "@/lib/entry-state";
import { parkClock, parkCountdown, parkNumbers, parkScene, parkSeconds, parkSounds, parkSteps, type ParkKind, type ParkPhase, type ParkScene, type ParkTimes } from "@/lib/park-monitor";
import { loadOwnMusic, ParkSound, saveOwnMusic } from "@/lib/park-sound";
import { EntryClock, EntryTrack, useStopTimer } from "./entry-timer";
import { useEntryState } from "./use-entry-state";

const COLORS: Record<ParkPhase, string> = { early: "#f6c430", regular: "#5ce5e9", late: "#ff9ec4" };
const CARDS = ["#f6c430", "#ff5f9e", "#5ce5e9", "#a98be8"];
const POSES = {
  wave: ["axo-winken", "axo-winken2", "axo-winken", "axo-winken2", "axo-winken3"],
  cards: ["axo-karten", "axo-karten", "axo-karten2"],
  joy: ["axo-jubel"],
  stop: ["axo-stopp", "axo-stopp", "axo-stopp2"],
  bye: ["axo-tschuess", "axo-tschuess", "axo-tschuess2"],
};
const IMAGES = [...new Set(Object.values(POSES).flat())];
/** Bei Verbindungsverlust gilt der letzte Stand noch so lange, danach verweist die Tafel aufs Team. */
const OFFLINE_GRACE = 45_000;
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type Props = {
  eventId: string; eventName: string; timeZone: string; firstDay: string; lastDay: string; dayLabel: string;
  initial: EntryState | null; statusUrl: string; initialTimes: ParkTimes | null; rehearsal: boolean; guestQr: string | null;
};

export function ParkMonitor({ eventId, eventName, timeZone, firstDay, lastDay, dayLabel, initial, statusUrl, initialTimes, rehearsal, guestQr }: Props) {
  const t = useTranslations("Park");
  const controls = useTranslations("EventPass");
  const stage = useRef<HTMLDivElement>(null);
  const { times, now } = useParkClock(eventId, initialTimes);
  const { state, offline, time, accept } = useEntryState(initial, statusUrl, 2300);
  const lost = useLost(offline);
  // Probe: die Uhr lässt sich verstellen und läuft von dort weiter.
  const [shift, setShift] = useState<number | null>(null);

  const scene = useMemo(() => {
    if (now === null) return null;
    const clock = parkClock(now, timeZone);
    let seconds = clock.seconds + (shift ?? 0);
    // Probe außerhalb der Messezeit: gleich mitten im Einlass beginnen, sonst wäre nur die Verabschiedung zu sehen.
    if (rehearsal && shift === null && times && (seconds < parkSteps(times)[0].at || seconds >= parkSeconds(times.ends))) seconds = parkSeconds(times.regular) + 60 + seconds % 600;
    const offset = rehearsal ? 0 : clock.date < firstDay ? -1 : clock.date > lastDay ? 1 : 0;
    return { seconds, ...parkScene(times, seconds, { hold: !!state && time.stopped, closed: state?.closed === true, live: !!state, numbers: parkNumbers(state) }, offset) };
  }, [now, timeZone, shift, rehearsal, firstDay, lastDay, times, state, time.stopped]);

  const { party, sound, soundOn, toggleSound, ownMusic, chooseMusic, volume, setVolume } = useShow(scene, state?.calledThrough ?? 0);
  useWakeLock();

  const jump = (target: number) => { if (now !== null) setShift(target - parkClock(now, timeZone).seconds); };
  const steps = times ? parkSteps(times) : [];

  return <div className="tc-park-page">
    <div className="tc-park" ref={stage}>
      {scene && <ParkStage scene={scene} times={times} eventName={eventName} dayLabel={dayLabel} rehearsal={rehearsal}
        state={state} time={time} guestQr={guestQr} lost={lost} party={party} />}
    </div>
    <div className="tc-park-controls">
      <div className="tc-park-row">
        <button type="button" className="tc-park-button" aria-pressed={soundOn} onClick={toggleSound}>{t(soundOn ? "soundOff" : "soundOn")}</button>
        <label className="tc-park-field">{t("volume")}<input type="range" min={0} max={100} value={volume} onChange={(e) => setVolume(Number(e.target.value))} /></label>
        <label className="tc-park-button tc-park-file">{t(ownMusic ? "musicChange" : "musicChoose")}
          <input type="file" accept="audio/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) chooseMusic(f); e.target.value = ""; }} />
        </label>
        {ownMusic && <><span className="tc-park-note">{ownMusic}</span><button type="button" className="tc-park-button" onClick={() => chooseMusic(null)}>{t("musicReset")}</button></>}
      </div>
      {rehearsal && times && scene && <div className="tc-park-row">
        <strong>{t("tryOut")}</strong>
        <button type="button" className="tc-park-button" onClick={() => jump(steps[0].at - 600)}>{t("tryBefore")}</button>
        {steps.map((s) => <button key={s.key} type="button" className="tc-park-button" onClick={() => { sound.current?.say([]); jump(s.at - 11); }}>{t("tryOpen", { phase: t(`phase.${s.key}`) })}</button>)}
        <button type="button" className="tc-park-button" onClick={() => jump(parkSeconds(times.ends) - 4)}>{t("tryEnd")}</button>
        <button type="button" className="tc-park-button" onClick={() => setShift(null)}>{t("tryNow")}</button>
      </div>}
      {rehearsal && <TryEntry eventId={eventId} state={state} stopped={time.stopped} disabled={offline} accept={accept} />}
      <p className="tc-park-note">{t("deviceHint")}</p>
      <StageDisplay getStage={() => stage.current} copy={{
        find: controls("stageFindScreen"), current: controls("stageCurrentScreen"), hint: controls("stageScreenHint"),
        unsupported: controls("stageScreenUnsupported"), unavailable: controls("stageFullscreenUnavailable"),
        screen: controls("stageScreen"), main: controls("stageMainScreen"), exitHint: controls("stageExitHint"),
      }} />
    </div>
  </div>;
}

/** Probe: Einlassstopp und Wartenummern direkt am Monitor auslösen. Wirkt nur auf die Probe, nie auf den echten Einlass. */
function TryEntry({ eventId, state, stopped, disabled, accept }: {
  eventId: string; state: EntryState | null; stopped: boolean; disabled: boolean; accept: (state: EntryState | null) => void;
}) {
  const t = useTranslations("Park");
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const waiting = Math.min(ENTRY_MAX_CALL, Math.max(0, (state?.issued ?? 0) - (state?.calledThrough ?? 0)));
  const free = !stopped && !state?.closed;
  const run = (action: EntryAction, value: number | null = null, times = 1) => start(async () => {
    setFailed(false);
    try {
      let revision = state?.revision ?? 0;
      for (let i = 0; i < times; i++) {
        const result = await entryCommand({ event: eventId, rehearsal: true, desk: false, action, value, revision,
          request: action === "issue" ? crypto.randomUUID() : null, firstBatch: action === "stop" ? 0 : null });
        if ("error" in result) { setFailed(true); return; }
        revision = result.state?.revision ?? revision;
        accept(result.state);
      }
    } catch { setFailed(true); }
  });
  const button = (label: string, enabled: boolean, action: () => void) =>
    <button type="button" className="tc-park-button" disabled={disabled || pending || !enabled} onClick={action}>{label}</button>;
  return <div className="tc-park-row">
    <strong>{t("tryEntry")}</strong>
    {button(t("tryStop"), free, () => run("stop", 15))}
    {button(t("tryShorter"), stopped && !state?.capacityHold, () => run("adjust", -5))}
    {button(t("tryLonger"), stopped && !state?.capacityHold, () => run("adjust", 5))}
    {button(t("tryFull"), !state?.capacityHold && !state?.closed, () => run("hold"))}
    {button(t("tryIssue"), stopped, () => run("issue", null, 5))}
    {button(t("tryResume"), stopped || state?.closed === true, () => run(state?.capacityHold ? "release" : "open"))}
    {button(t("tryCall"), free && waiting > 0, () => run("call", Math.min(5, waiting)))}
    {failed && <span role="alert" className="tc-park-note">{t("errors.unavailable")}</span>}
  </div>;
}

function ParkStage({ scene, times, eventName, dayLabel, rehearsal, state, time, guestQr, lost, party }: {
  scene: ParkScene & { seconds: number }; times: ParkTimes | null; eventName: string; dayLabel: string; rehearsal: boolean;
  state: EntryState | null; time: ReturnType<typeof useEntryState>["time"]; guestQr: string | null; lost: boolean; party: number;
}) {
  const t = useTranslations("Park");
  const entry = useTranslations("Entry");
  const { kind, phase, next } = scene;
  const talk = Math.floor(scene.seconds / 8);
  const opening = kind === "open" && scene.since < 7;
  const pose = kind === "over" || kind === "closed" ? "bye" : kind === "pause" ? "stop" : opening || (kind === "open" && talk % 3 === 2) ? "joy" : kind === "open" ? "cards" : "wave";
  const counting = kind === "countdown";
  const curtain = kind !== "open";
  const wall = phase ? COLORS[phase] : "#5ce5e9";
  const clock = parkClockText(scene.seconds);
  const lines = t.raw(`bubble.${kind === "open" || kind === "pause" ? kind : pose === "bye" ? "over" : "before"}`) as string[];

  // Wartenummern und Einlassstopp vom Team; bei Verbindungsverlust zeigt die Tafel keinen alten Stand.
  const numbers = kind === "open" && !lost ? parkNumbers(state) : null;
  const stop = kind === "pause" && !time.manual;
  const timer = useStopTimer(stop && !lost, time.seconds, state);
  const showClock = stop && !lost;

  let head: string, title: string, sub: string, extra: string | null = null;
  if (kind === "open") {
    head = phase ? t(`head.${phase}`) : t("head.open");
    title = phase ? t(`phase.${phase}`) : t("title.open");
    sub = phase ? t(`sub.${phase}`) : t("sub.open");
    if (numbers && state) {
      head = phase ? t(`phase.${phase}`) : t("title.open");
      title = numbers === "wait" ? t("numbersTitle") : state.lastCallFrom === state.calledThrough
        ? t("numberOne", { number: state.calledThrough }) : t("numberRange", { from: state.lastCallFrom, to: state.calledThrough });
      sub = numbers === "wait" ? entry("waitCall") : t("numbersGo");
    }
    if (!lost && state?.paidCalling?.length) extra = entry("paidCalling", { numbers: state.paidCalling.join(", ") });
    else if (!lost && !numbers && state && state.calledThrough > 0) extra = entry("calledThrough", { number: state.calledThrough });
  } else {
    head = t(`head.${stop ? "stop" : kind}`);
    title = t(`title.${kind}`);
    sub = kind === "soon" ? t("sub.soon", { day: dayLabel }) : stop ? entry("numberDesk") : t(`sub.${kind}`);
  }
  if (lost && kind !== "over" && kind !== "soon") sub = t("askTeam");

  // Karte rechts: nächste Öffnung oder Schluss des Tages, darunter der QR-Code für die eigene Wartenummer
  const card: [string, string, string] | null = kind !== "before" && kind !== "open" ? null : next
    ? [t("cardNext", { phase: t(`phase.${next.key}`) }), parkCountdown(scene.left), t("cardAt", { time: parkClockText(next.at) })]
    : times ? [t("cardEnds"), times.ends, t("clock")] : null;
  const qr = guestQr && (kind === "pause" || kind === "open" && state?.hasQueue) ? guestQr : null;

  return <div className="tc-park-stage" data-kind={kind} data-curtain={curtain} data-wide={!card && !qr} data-stop={showClock} data-qr={!!qr} style={{ "--wall": wall } as CSSProperties}>
    <div className="tc-park-sun" /><div className="tc-park-doodle" />
    <img className="tc-park-wheel" src="/park/riesenrad.webp" alt="" />
    <img className="tc-park-skyline" src="/park/park.webp" alt="" />
    <div className="tc-park-curtain tc-park-left" /><div className="tc-park-curtain tc-park-right" />
    <div className="tc-park-flags" aria-hidden="true">{Array.from({ length: 22 }, (_, i) => <i key={i} style={{ background: CARDS[i % 4], animationDelay: `-${(i % 4) * 0.3}s` }} />)}</div>
    <div className="tc-park-bar"><img src="/tracacon-wortmarke.webp" alt="Tracacon" /><span>{rehearsal ? t("practice") : eventName}</span><b data-testid="park-clock">{clock} {t("clock")}</b></div>

    {counting && next ? <div className="tc-park-last" role="timer">
      <p>{t("opensIn", { phase: t(`phase.${next.key}`) })}</p><b key={scene.left}>{scene.left}</b>
    </div> : <>
      <div className="tc-park-board">
        <Bulbs />
        <div key={`${kind}${phase}${numbers ?? ""}${numbers ? state?.calledThrough : ""}`} aria-live={showClock ? "off" : "polite"}>
          <p className="tc-park-head">{head}</p><h1 data-long={numbers === "wait" || !!extra}>{title}</h1>
          {showClock && <>
            <p className="tc-park-guess">{entry("estimated")}</p>
            <EntryClock seconds={timer.seconds} change={timer.change} hue={timer.hue} revision={state?.revision} />
            <EntryTrack progress={timer.progress} finished={timer.seconds === 0} mascot="/park/pika.webp" />
          </>}
          <p className="tc-park-sub">{sub}</p>
          {extra && <p className="tc-park-extra">{extra}</p>}
        </div>
      </div>
      {card && <div className="tc-park-card"><span>{card[0]}</span><b data-long={card[1].length > 7 ? "2" : card[1].length > 5 ? "1" : undefined}>{card[1]}</b><i>{card[2]}</i></div>}
      {qr && <div className="tc-park-qr"><img src={qr} alt={entry("guestQr")} /><span>{entry("guestScan")}</span></div>}
      {pose !== "cards" && <div className="tc-park-bubble">{lines[(kind === "open" ? Math.floor(talk / 3) : talk) % lines.length]}</div>}
    </>}
    <img className="tc-park-gengar" src="/park/gengar.webp" alt="" data-on={kind === "pause" || kind === "closed"} />
    {!qr && kind !== "pause" && !counting && <img className="tc-park-pika" src="/park/pika.webp" alt="" />}
    <Mascot pose={pose} />
    {times && <ParkTrack times={times} scene={scene} />}
    {kind === "open" && <Confetti key={party} party={party} />}
  </div>;
}

const parkClockText = (seconds: number) => {
  const s = ((seconds % 86400) + 86400) % 86400;
  return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}`;
};

/** Der Achterbahnzug fährt vom ersten Einlass bis zum Ende. */
function ParkTrack({ times, scene }: { times: ParkTimes; scene: ParkScene }) {
  const t = useTranslations("Park");
  const steps = parkSteps(times);
  const end = parkSeconds(times.ends);
  const place = (at: number) => (at - steps[0].at) / (end - steps[0].at) * 100;
  const reached = scene.kind === "over" ? steps.length - 1 : steps.findIndex((s) => s.key === scene.phase);
  // Liegen zwei Zeiten eng beieinander, rücken die Beschriftungen auseinander.
  const labels: number[] = [];
  for (const s of steps) labels.push(Math.max(place(s.at), labels.length ? labels[labels.length - 1] + 14 : 0));
  return <>
    <div className="tc-park-train" style={{ left: `${4 + 92 * scene.day}%`, transform: `translateX(${-25 - 57 * Math.min(1, scene.day * 6)}%)` }}><img src="/park/zug.webp" alt="" /></div>
    <div className="tc-park-track">
      <div className="tc-park-rail">{steps.map((s, i) => <i key={s.key} data-on={i <= reached} style={{ width: `${place(steps[i + 1]?.at ?? end) - place(s.at)}%`, background: COLORS[s.key] }} />)}</div>
      <div className="tc-park-sleepers" />
      <div className="tc-park-labels">
        {steps.map((s, i) => <div key={s.key} style={{ left: `${labels[i]}%` }}><b>{parkClockText(s.at)}</b>{t(`phase.${s.key}`)}</div>)}
        <div className="tc-park-end"><b>{times.ends}</b>{t("end")}</div>
      </div>
    </div>
  </>;
}

const BULBS = [
  ...Array.from({ length: 16 }, (_, i) => [1.05 + i * 2.65, 1.05]), ...Array.from({ length: 11 }, (_, i) => [43.45, 1.05 + i * 2.72]),
  ...Array.from({ length: 16 }, (_, i) => [43.45 - i * 2.65, 30.95]), ...Array.from({ length: 11 }, (_, i) => [1.05, 30.95 - i * 2.72]),
];
function Bulbs() {
  return <svg viewBox="0 0 44.5 32" preserveAspectRatio="none" aria-hidden="true">{BULBS.map(([x, y], i) => <circle key={i} cx={x} cy={y} r=".55" />)}</svg>;
}

/** Legetrick: wenige Papierbilder im Wechsel, ruckelig wie von Hand geschoben. */
function Mascot({ pose }: { pose: keyof typeof POSES }) {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    if (reduced()) return;
    const timer = setInterval(() => setFrame((f) => (f + 1) % 60), 340);
    return () => clearInterval(timer);
  }, []);
  const shown = POSES[pose][frame % POSES[pose].length];
  return <div className="tc-park-mascot" data-pose={pose}>
    <div>{IMAGES.map((name) => <img key={name} src={`/park/${name}.webp`} alt="" data-on={name === shown} />)}</div>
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
    const colors = ["#f6c430", "#ff6fa5", "#5ce5e9", "#a98be8"];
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

/** Uhr nach dem Server und Einlasszeiten; geänderte Zeiten kommen binnen einer halben Minute an. */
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
    void load();
    return () => { running = false; clearInterval(tick); clearInterval(refresh); };
  }, [eventId]);
  return { times, now };
}

function useLost(offline: boolean) {
  const [lost, setLost] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLost(offline), offline ? OFFLINE_GRACE : 0);
    return () => clearTimeout(timer);
  }, [offline]);
  return lost;
}

/** Ton und Konfetti beim Wechsel der Bilder */
function useShow(scene: ParkScene | null, called: number) {
  const sound = useRef<ParkSound | null>(null);
  const before = useRef<ParkScene | null>(null);
  const [party, setParty] = useState(0);
  const [soundOn, setSoundOn] = useState(false);
  const [ownMusic, setOwnMusic] = useState<string | null>(null);
  const [volume, setVolumeState] = useState(45);

  useEffect(() => {
    const player = new ParkSound();
    sound.current = player;
    void loadOwnMusic().then((file) => {
      if (!file || sound.current !== player) return;
      player.music(file);
      setOwnMusic(file.name);
    });
    return () => { player.dispose(); if (sound.current === player) sound.current = null; };
  }, []);

  const kind: ParkKind | undefined = scene?.kind;
  const phase = scene?.phase;
  const left = kind === "countdown" ? scene!.left : 0;
  const latest = useRef(scene);
  useEffect(() => { latest.current = scene; });
  useEffect(() => {
    const now = latest.current;
    if (!now) return;
    const files = parkSounds(before.current, now);
    before.current = now;
    if (sound.current) {
      sound.current.quiet = now.kind === "countdown";
      if (files.length) sound.current.say(files);
    }
    if (!files.includes("fanfare") || now.kind !== "open") return;
    const timer = setTimeout(() => setParty((n) => n + 1), 0);
    return () => clearTimeout(timer);
  }, [kind, phase]);
  useEffect(() => { if (left) sound.current?.beep(left); }, [left]);
  // Neue Nummern aufgerufen: kurzer Zweiklang, aber nicht beim ersten Laden
  const lastCall = useRef(called);
  useEffect(() => {
    if (called > lastCall.current) sound.current?.gong();
    lastCall.current = called;
  }, [called]);

  const toggleSound = useCallback(() => {
    if (soundOn) sound.current?.stop(); else sound.current?.start();
    setSoundOn(!soundOn);
  }, [soundOn]);
  const chooseMusic = useCallback((file: File | null) => {
    sound.current?.music(file);
    setOwnMusic(file?.name ?? null);
    void saveOwnMusic(file);
  }, []);
  const setVolume = useCallback((value: number) => {
    if (sound.current) sound.current.volume = value / 100;
    setVolumeState(value);
  }, []);
  return { party, sound, soundOn, toggleSound, ownMusic, chooseMusic, volume, setVolume };
}

/** Bildschirm wach halten, soweit das Gerät es erlaubt */
function useWakeLock() {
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
