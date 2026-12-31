"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import type { PublicDraw } from "@/lib/event-pass/model";
import { StageDisplay, type StageDisplayCopy } from "./stage-display";

export type StageCopy = { idle: string; brand: string; offline: string; ticket: string };

/** Leinwand mit Auslosung; woher die Ziehung kommt (Server oder dieses Gerät), entscheidet der Aufrufer. */
export function StageView({ draw, offline = false, copy, displayCopy }: {
  draw: PublicDraw | null;
  offline?: boolean;
  displayCopy: StageDisplayCopy;
  copy: StageCopy;
}) {
  const stage = useRef<HTMLElement>(null);
  const [presenting, setPresenting] = useState(false);
  const [run, setRun] = useState(0);
  useEffect(() => {
    const currentStage = stage.current;
    let wasFullscreen = false;
    function onFullscreenChange() {
      const current = Boolean(currentStage && document.fullscreenElement === currentStage);
      setPresenting(current);
      // Wurde bereits gezogen, soll der eigentliche Start auf der Leinwand nicht verpasst werden.
      if (current && !wasFullscreen) setRun(n => n + 1);
      wasFullscreen = current;
    }
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  return (
    <section ref={stage} className="tc-stage" data-stage-screen data-presenting={presenting ? "true" : "false"}>
      <div className="tc-stage-bar" aria-hidden="true"><img src="/tracacon-wortmarke.webp" alt="" /></div>
      {!presenting && <StageDisplay getStage={() => stage.current} copy={displayCopy} />}
      {offline ? <div className="tc-stage-idle"><p role="status">{copy.offline}</p></div> : draw ? (
        <Fragment key={`${draw.id}:${run}`}>
        <div className="tc-stage-logo-intro" data-stage-intro aria-hidden="true">
            <div className="tc-stage-logo-plate"><img src="/tracacon-wortmarke.webp" alt="" /></div>
            <img className="tc-stage-logo-axolotl" src="/tracacon-axolotl.webp" alt="" />
            <p className="tc-stage-logo-line">{copy.brand}</p>
          </div>
        <div className="tc-stage-reveal" data-stage-reveal aria-live="polite">
          <div className="tc-stage-foil" aria-hidden="true">
            <div className="tc-stage-foil-top" />
            <div className="tc-stage-foil-body">
              <img className="tc-stage-pack-logo" src="/tracacon-wortmarke.webp" alt="" />
              <img className="tc-stage-pack-axolotl" src="/tracacon-axolotl.webp" alt="" />
              <span className="tc-stage-foil-series">LUCKY PACK</span>
            </div>
          </div>
          <div className="tc-stage-card" data-stage-card>
            <div className="tc-stage-card-inner">
              <p className="tc-stage-ticket-caption">{copy.ticket}</p>
              {draw.color ? (
                <div className="tc-stage-color" data-stage-color style={{ background: draw.color.background, color: draw.color.text }}>
                  <span>{draw.color.label}</span>
                  <strong className="tc-stage-draw-number" data-stage-number>{draw.number}</strong>
                </div>
              ) : <strong className="tc-stage-draw-number" data-stage-number>{draw.number}</strong>}
              <p className="tc-stage-prize">{draw.prize}</p>
            </div>
          </div>
        </div>
        </Fragment>
      ) : <div className="tc-stage-idle">
        <img className="tc-stage-idle-axolotl" src="/tracacon-axolotl.webp" alt="" />
        <p className="tc-stage-wordmark">{copy.brand}</p>
        <p>{copy.idle}</p>
      </div>}
    </section>
  );
}

export function StageScreen({ initial, initialOffline, statusUrl, copy, displayCopy }: {
  initial: PublicDraw | null;
  initialOffline: boolean;
  statusUrl: string;
  displayCopy: StageDisplayCopy;
  copy: StageCopy;
}) {
  const [draw, setDraw] = useState(initial);
  const [offline, setOffline] = useState(initialOffline);
  useEffect(() => {
    let stop = false;
    let controller: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      controller = new AbortController();
      const deadline = setTimeout(() => controller?.abort(), 4000);
      try {
        const response = await fetch(statusUrl, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("stage unavailable");
        const data = (await response.json()) as { draw: PublicDraw | null };
        if (!stop) {
          setDraw(data.draw);
          setOffline(false);
        }
      } catch {
        if (!stop) setOffline(true);
      } finally {
        clearTimeout(deadline);
        if (!stop) timer = setTimeout(poll, 1800);
      }
    }
    void poll();
    return () => { stop = true; clearTimeout(timer); controller?.abort(); };
  }, [statusUrl]);
  return <StageView draw={draw} offline={offline} copy={copy} displayCopy={displayCopy} />;
}
