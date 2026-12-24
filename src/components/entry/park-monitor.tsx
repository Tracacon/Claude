"use client";

/* eslint-disable @next/next/no-img-element -- Figuren und Kulisse sind lokale Dateien in fester Größe */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { StageDisplay } from "@/components/event-pass/stage-display";
import type { EntryState } from "@/lib/entry-state";
import { parkClock, parkCountdown, parkScene, parkSeconds, parkSounds, parkSteps, type ParkKind, type ParkPhase, type ParkScene, type ParkTimes } from "@/lib/park-monitor";
import { loadOwnMusic, ParkSound, saveOwnMusic } from "@/lib/park-sound";
import { useEntryState } from "./use-entry-state";

const COLORS: Record<ParkPhase, string> = { early: "#f6c430", regular: "#5ce5e9", late: "#ff9ec4" };
const FLAGS = ["#f6c430", "#ff9ec4", "#5ce5e9", "#a98be8", "#fff4e4"];
const POSES = {
  wave: ["axo-winken", "axo-winken2", "axo-winken", "axo-winken2", "axo-winken3"],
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
  initial: EntryState | null; statusUrl: string; initialTimes: ParkTimes | null; rehearsal: boolean;
};

export function ParkMonitor({ eventId, eventName, timeZone, firstDay, lastDay, dayLabel, initial, statusUrl, initialTimes, rehearsal }: Props) {
  const t = useTranslations("Park");
  const controls = useTranslations("EventPass");
  const stage = useRef<HTMLDivElement>(null);
  const { times, now } = useParkClock(eventId, initialTimes);
  const { state, offline, time } = useEntryState(initial, statusUrl, 2300);
  const lost = useLost(offline);
  // Probe: die Uhr lässt sich verstellen und läuft von dort weiter.
  const [shift, setShift] = useState<number | null>(null);

  const scene = useMemo(() => {
    if (now === null) return null;
    const clock = parkClock(now, timeZone);
    const seconds = shift === null ? clock.seconds : clock.seconds + shift;
    const offset = rehearsal ? 0 : clock.date < firstDay ? -1 : clock.date > lastDay ? 1 : 0;
    return { seconds, ...parkScene(times, seconds, { hold: !!state && time.stopped, closed: state?.closed === true }, offset) };
  }, [now, timeZone, shift, rehearsal, firstDay, lastDay, times, state, time.stopped]);

  const { party, sound, soundOn, toggleSound, ownMusic, chooseMusic, volume, setVolume } = useShow(scene);
  useWakeLock();

  const jump = (target: number) => { if (now !== null) setShift(target - parkClock(now, timeZone).seconds); };
  const steps = times ? parkSteps(times) : [];

  return <div className="tc-park-page">
    <div className="tc-park" ref={stage}>
      {scene && <ParkStage scene={scene} times={times} eventName={eventName} dayLabel={dayLabel} rehearsal={rehearsal}
        pauseSeconds={time.manual ? 0 : time.seconds} lost={lost} party={party} />}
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
      <p className="tc-park-note">{t("deviceHint")}</p>
      <StageDisplay getStage={() => stage.current} copy={{
        find: controls("stageFindScreen"), current: controls("stageCurrentScreen"), hint: controls("stageScreenHint"),
        unsupported: controls("stageScreenUnsupported"), unavailable: controls("stageFullscreenUnavailable"),
        screen: controls("stageScreen"), main: controls("stageMainScreen"), exitHint: controls("stageExitHint"),
      }} />
    </div>
  </div>;
}

function ParkStage({ scene, times, eventName, dayLabel, rehearsal, pauseSeconds, lost, party }: {
  scene: ParkScene & { seconds: number }; times: ParkTimes | null; eventName: string; dayLabel: string; rehearsal: boolean;
  pauseSeconds: number; lost: boolean; party: number;
}) {
  const t = useTranslations("Park");
  const { kind, phase, next } = scene;
  const talk = Math.floor(scene.seconds / 8);
  const opening = kind === "open" && scene.since < 7;
  const pose = kind === "over" || kind === "closed" ? "bye" : kind === "pause" ? "stop" : opening || (kind === "open" && talk % 3 === 2) ? "joy" : "wave";
  const counting = kind === "countdown";
  const curtain = kind !== "open";
  const wall = kind === "pause" ? "#ff8d8d" : kind === "over" || kind === "closed" ? "#a98be8" : phase ? COLORS[phase] : "#bfeef2";
  const clock = parkClockText(scene.seconds);
  const lines = t.raw(`bubble.${kind === "open" || kind === "pause" ? kind : pose === "bye" ? "over" : "before"}`) as string[];

  let head: string, title: string, sub: string;
  if (kind === "open" && phase) { head = t(`head.${phase}`); title = t(`phase.${phase}`); sub = t(`sub.${phase}`); }
  else { head = t(`head.${kind}`); title = t(`title.${kind}`); sub = kind === "soon" ? t("sub.soon", { day: dayLabel }) : t(`sub.${kind}`); }
  if (lost && kind !== "over" && kind !== "soon") sub = t("askTeam");

  // Eintrittskarte rechts: nächste Öffnung, Ende der Pause oder Schluss des Tages
  let card: [string, string, string] | null = null;
  if (kind === "pause") card = pauseSeconds > 0 ? [t("cardPause"), parkCountdown(pauseSeconds), t("cardGuess")] : null;
  else if (kind === "before" || kind === "open") card = next
    ? [t("cardNext", { phase: t(`phase.${next.key}`) }), parkCountdown(scene.left), t("cardAt", { time: parkClockText(next.at) })]
    : times ? [t("cardEnds"), times.ends, t("clock")] : null;

  return <div className="tc-park-stage" data-kind={kind} data-curtain={curtain} data-wide={!card} style={{ "--wall": wall } as CSSProperties}>
    <div className="tc-park-sun" /><div className="tc-park-doodle" />
    <img className="tc-park-wheel" src="/park/riesenrad.webp" alt="" />
    <img className="tc-park-skyline" src="/park/park.webp" alt="" />
    <div className="tc-park-curtain tc-park-left" /><div className="tc-park-curtain tc-park-right" />
    <div className="tc-park-flags" aria-hidden="true">{Array.from({ length: 26 }, (_, i) => <i key={i} style={{ background: FLAGS[i % 5], animationDelay: `-${(i % 4) * 0.3}s` }} />)}</div>
    <div className="tc-park-bar"><img src="/tracacon-wortmarke.webp" alt="Tracacon" /><span>{rehearsal ? t("practice") : eventName}</span><b data-testid="park-clock">{clock} {t("clock")}</b></div>

    {counting && next ? <div className="tc-park-last" role="timer">
      <p>{t("opensIn", { phase: t(`phase.${next.key}`) })}</p><b key={scene.left}>{scene.left}</b>
    </div> : <>
      <div className="tc-park-board">
        <Bulbs />
        <div key={`${kind}${phase}`} aria-live="polite"><p className="tc-park-head">{head}</p><h1>{title}</h1><p className="tc-park-sub">{sub}</p></div>
      </div>
      {card && <div className="tc-park-ticket"><div><span>{card[0]}</span><hr /><b data-long={card[1].length > 7 ? "2" : card[1].length > 5 ? "1" : undefined}>{card[1]}</b><i>{card[2]}</i></div></div>}
      <div className="tc-park-bubble">{lines[talk % lines.length]}</div>
    </>}
    <Mascot pose={pose} />
    {times && <ParkTrack times={times} scene={scene} />}
    <Confetti key={party} party={party} />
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
    const colors = ["#f6c430", "#ff6fa5", "#5ce5e9", "#a98be8", "#fff"];
    const bits = Array.from({ length: 150 }, (_, i) => {
      const side = i % 2 ? 1 : -1;
      return { x: side > 0 ? 0 : 1, y: 0.75, u: side * (0.12 + Math.random() * 0.6), v: -0.5 - Math.random() * 0.85, r: Math.random() * 6, spin: Math.random() * 8 - 4, c: colors[i % 5] };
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
        g.fillStyle = b.c;
        g.fillRect(-w * 0.006, -w * 0.008, w * 0.012, w * 0.016);
        g.strokeRect(-w * 0.006, -w * 0.008, w * 0.012, w * 0.016);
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
function useShow(scene: ParkScene | null) {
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
