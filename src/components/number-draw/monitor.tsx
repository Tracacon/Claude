"use client";

/* eslint-disable @next/next/no-img-element -- Originalassets lokal, identisch mit Besuchermonitor */
import { useEffect, useRef, useState } from "react";
import "@fontsource-variable/montserrat/wght-italic.css";
import type { PublicDraw } from "@/lib/event-pass/model";
import type { StageCopy } from "@/components/event-pass/stage-screen";
import { StageDisplay, type StageDisplayCopy } from "@/components/event-pass/stage-display";
import { startParkScene, type ParkRoom } from "@/lib/park-scene";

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
export function NumberDrawMonitor({ draw, copy, displayCopy, drawingLabel, headerLabel, idleHint, stageLabel }: {
  draw: PublicDraw | null;
  copy: StageCopy;
  displayCopy: StageDisplayCopy;
  drawingLabel: string;
  headerLabel: string;
  idleHint: string;
  stageLabel: string;
}) {
  const stage = useRef<HTMLElement>(null);
  const [presenting, setPresenting] = useState(false);
  const [run, setRun] = useState(0);
  useEffect(() => {
    const currentStage = stage.current;
    let wasFullscreen = false;
    function fullscreenChange() {
      const current = Boolean(currentStage && document.fullscreenElement === currentStage);
      setPresenting(current);
      if (current && !wasFullscreen) setRun(n => n + 1);
      wasFullscreen = current;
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
        {draw ? <div key={`${draw.id}:${run}`} className="tc-number-draw" data-stage-reveal aria-live="polite">
          <div className="tc-number-reveal-pack" data-stage-intro aria-hidden="true">
            <img src="/tracacon-wortmarke.webp" alt="" />
            <strong>LUCKY PACK</strong>
            <span>{drawingLabel}</span>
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
    {!presenting && <StageDisplay getStage={() => stage.current} copy={displayCopy} />}
  </section>;
}
