"use client";

/* eslint-disable @next/next/no-img-element -- Originalassets lokal, identisch mit Besuchermonitor */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import "@fontsource-variable/montserrat/wght-italic.css";
import type { NumberDraw } from "@/lib/number-draw";
import type { PublicDraw } from "@/lib/event-pass/model";
import type { StageCopy } from "@/components/event-pass/stage-screen";
import { StageDisplay, type StageDisplayCopy } from "@/components/event-pass/stage-display";
import { startParkScene, type ParkRoom } from "@/lib/park-scene";
import { CUSTOM_DRAW_REVEAL_SECONDS, REDRAW_PRELUDE_SECONDS, DRAW_SOUND_STORAGE_KEY, MAX_DRAW_SOUND_BYTES, NumberDrawSound } from "@/lib/number-draw-sound";
import { useTranslations } from "next-intl";

/** Original-Kritzeleien und Axolotl vom Einlass. Keine Gastdaten und kein Netzwerk-Polling. */
function DrawScene() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const figure = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    const el = canvas.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const room = (): ParkRoom | null => {
      const stage = el.getBoundingClientRect(), box = figure.current?.getBoundingClientRect();
      if (!box || !stage.width) return null;
      const unit = 100 / stage.width, x = (box.left - stage.left) * unit;
      return { figure: { x, y: (box.top - stage.top) * unit, w: box.width * unit, h: box.height * unit }, lane: x - 6.5 };
    };
    return startParkScene({ canvas: el, room, friends: [], onReady: () => setLive(true), onLost: () => setLive(false) });
  }, []);
  return <>
    <canvas ref={canvas} className="tc-park-scene" aria-hidden="true" />
    <div ref={figure} className="tc-park-figure" aria-hidden="true"><img src="/park/axolotl.webp" alt="" data-on={!live} /></div>
  </>;
}

/** Eigene Monitoransicht. Die alte Messepass-Leinwand und sämtliche Ziehungsdaten bleiben unverändert. */
export function NumberDrawMonitor({ draw, latestDraw, isRedraw, copy, displayCopy, drawingLabel, headerLabel, idleHint, stageLabel }: {
  draw: PublicDraw | null;
  latestDraw: NumberDraw | null;
  isRedraw: boolean;
  copy: StageCopy;
  displayCopy: StageDisplayCopy;
  drawingLabel: string;
  headerLabel: string;
  idleHint: string;
  stageLabel: string;
}) {
  const stage = useRef<HTMLElement>(null);
  const [presenting, setPresenting] = useState(false);
  const t = useTranslations("NumberDraw");
  const sound = useRef<NumberDrawSound | null>(null);
  const [soundState, setSoundState] = useState<"off" | "ready" | "blocked">("off");
  const [volume, setVolume] = useState(65);
  const [customName, setCustomName] = useState("");
  const [customError, setCustomError] = useState(false);
  const [loadingSound, setLoadingSound] = useState(false);
  const soundFile = useRef<HTMLInputElement>(null);
  const restoreGeneration = useRef(0);

  useEffect(() => {
    const generation = ++restoreGeneration.current;
    let cancelled = false;
    try {
      const raw = localStorage.getItem(DRAW_SOUND_STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as { name?: unknown; data?: unknown };
      if (typeof saved.name !== "string" || typeof saved.data !== "string" || saved.data.length > MAX_DRAW_SOUND_BYTES * 1.4) throw Error();
      const bytes = Uint8Array.from(atob(saved.data), c => c.charCodeAt(0));
      const audio = sound.current ??= new NumberDrawSound();
      void audio.loadCustom(bytes.buffer).then(() => {
        if (!cancelled && generation === restoreGeneration.current) setCustomName(saved.name as string);
      }, () => {
        if (!cancelled && generation === restoreGeneration.current) setCustomError(true);
      });
    } catch { queueMicrotask(() => { if (!cancelled && generation === restoreGeneration.current) setCustomError(true); }); }
    return () => { cancelled = true; };
  }, []);

  async function importSound(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_DRAW_SOUND_BYTES) { setCustomError(true); return; }
    setLoadingSound(true);
    setCustomError(false);
    const generation = ++restoreGeneration.current;
    try {
      const bytes = await file.arrayBuffer();
      const audio = sound.current ??= new NumberDrawSound();
      await audio.loadCustom(bytes);
      if (generation !== restoreGeneration.current) return;
      // Ton bleibt nur in diesem Browserprofil. Keine Audio-Datei im öffentlichen Repository.
      const data = btoa(Array.from(new Uint8Array(bytes), x => String.fromCharCode(x)).join(""));
      try {
        localStorage.setItem(DRAW_SOUND_STORAGE_KEY, JSON.stringify({ name: file.name, data }));
      } catch {
        // Der Ton ist für dieses Fenster trotzdem benutzbar; Status macht den
        // fehlenden dauerhaften Speicher sichtbar.
        setCustomError(true);
      }
      setCustomName(file.name);
    } catch { setCustomError(true); }
    finally { if (generation === restoreGeneration.current) setLoadingSound(false); }
  }

  function clearSound() {
    ++restoreGeneration.current;
    sound.current?.clearCustom();
    sound.current?.mute();
    setSoundState("off");
    try { localStorage.removeItem(DRAW_SOUND_STORAGE_KEY); setCustomError(false); }
    catch { setCustomError(true); }
    setCustomName("");
    setLoadingSound(false);
    if (soundFile.current) soundFile.current.value = "";
  }
  const drawId = draw?.id;
  const lastId = latestDraw?.id, lastStatus = latestDraw?.status;
  const previousDrawId = useRef<string | undefined>(undefined);
  useEffect(() => {
    const previous = previousDrawId.current;
    previousDrawId.current = drawId;
    // Dieselbe Ziehung/Statusaktualisierung und Vollbildwechsel lösen nichts erneut aus.
    if (!sound.current?.active || previous === drawId) return;
    if (drawId) {
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (isRedraw) {
        if (reduced) sound.current.playCue("absent");
        else sound.current.playRedraw();
      } else if (!reduced) sound.current.play();
    } else if (previous && previous === lastId && (lastStatus === "claimed" || lastStatus === "absent")) {
      sound.current.playCue(lastStatus);
    } else sound.current.stop();
  }, [drawId, isRedraw, lastId, lastStatus]);
  useEffect(() => () => { sound.current?.dispose(); sound.current = null; }, []);
  async function toggleSound() {
    if (soundState === "ready") {
      sound.current?.mute();
      setSoundState("off");
      return;
    }
    const audio = sound.current ??= new NumberDrawSound();
    audio.setVolume(volume / 100);
    const ready = await audio.enable();
    setSoundState(ready ? "ready" : "blocked");
  }
  useEffect(() => {
    const currentStage = stage.current;
    function fullscreenChange() {
      const current = Boolean(currentStage && document.fullscreenElement === currentStage);
      setPresenting(current);
    }
    document.addEventListener("fullscreenchange", fullscreenChange);
    return () => document.removeEventListener("fullscreenchange", fullscreenChange);
  }, []);

  return <section ref={stage} className="tc-number-stage" data-stage-screen data-presenting={presenting ? "true" : "false"}>
    <div className="tc-number-viewport">
      <div className="tc-park-stage tc-number-board" data-kind="open">
        <div className="tc-park-bar tc-stage-bar">
          <img src="/tracacon-wortmarke.webp" alt="Tracacon" />
          <span>{headerLabel}</span>
          <b>{stageLabel}</b>
        </div>
        <DrawScene />
        {draw ? <div key={draw.id} style={{ "--tc-draw-reveal": `${CUSTOM_DRAW_REVEAL_SECONDS + (isRedraw ? REDRAW_PRELUDE_SECONDS : 0)}s` } as CSSProperties} className="tc-number-draw" data-stage-reveal aria-live="polite">
          <div className="tc-number-reveal-pack" data-stage-intro aria-hidden="true">
            <img src="/tracacon-wortmarke.webp" alt="" />
            <strong>LUCKY PACK</strong>
            <span>{drawingLabel}</span>
            <div className="tc-number-progress" aria-hidden="true"><i /></div>
          </div>
          <div className="tc-number-ticket" data-stage-card>
            <p className="tc-number-caption">{copy.ticket}</p>
            <div className="tc-number-color" data-stage-color style={draw.color ? { background: draw.color.background, color: draw.color.text } : undefined}>
              {draw.color && <span>{draw.color.label}</span>}
              <strong data-stage-number>{draw.number}</strong>
            </div>
            <p className="tc-number-prize" data-long={draw.prize.length > 40}>{draw.prize}</p>
          </div>
        </div> : <div className="tc-park-board tc-number-idle">
          <div><p className="tc-park-head">{headerLabel}</p><h1>{copy.idle}</h1><p className="tc-park-sub">{idleHint}</p></div>
        </div>}
        <p className="tc-park-strip">TRADING · DEALING · CONNECTING</p>
      </div>
    </div>
    {!presenting && <div className="tc-number-sound-controls">
      <button type="button" className="tc-stage-secondary" onClick={() => void toggleSound()} disabled={!customName && soundState !== "ready"} aria-pressed={soundState === "ready"}>
        {soundState === "ready" ? t("soundMute") : t("soundEnable")}
      </button>
      <label>{t("soundVolume")} <input type="range" min={0} max={100} value={volume} onChange={(e) => {
        const level = Number(e.currentTarget.value); setVolume(level); sound.current?.setVolume(level / 100);
      }} /> <span>{volume}%</span></label>
      <button type="button" className="tc-stage-secondary" disabled={soundState !== "ready" || !customName || loadingSound} onClick={() => sound.current?.play()}>{t("soundTest")}</button>
      <span role="status">{t(!customName ? "customSoundMissing" : soundState === "ready" ? "soundReady" : soundState === "blocked" ? "soundBlocked" : "soundHint")}</span>
      <input ref={soundFile} type="file" accept="audio/*,.mp3,.wav,.m4a" className="sr-only" aria-label={t("customSoundChoose")} disabled={loadingSound} onChange={(e) => {
        const file = e.currentTarget.files?.[0]; e.currentTarget.value = ""; void importSound(file);
      }} />
      <button type="button" className="tc-stage-secondary" disabled={loadingSound} onClick={() => soundFile.current?.click()}>{t("customSoundChoose")}</button>
      {customName && <>
        <span className="tc-number-sound-file" title={customName}>{t("customSoundReady", { name: customName })}</span>
        <button type="button" className="tc-stage-secondary" disabled={loadingSound} onClick={clearSound}>{t("customSoundClear")}</button>
      </>}
      {loadingSound && <span role="status">{t("customSoundLoading")}</span>}
      {customError && <span role="alert">{t("customSoundError")}</span>}
    </div>}
    {!presenting && <StageDisplay getStage={() => stage.current} copy={displayCopy} />}
  </section>;
}
