"use client";

import { useEffect, useRef, useState } from "react";
import type { PublicDraw } from "@/lib/event-pass/model";
import { StageDisplay, type StageDisplayCopy } from "./stage-display";

export function StageScreen({ initial, initialOffline, statusUrl, copy, displayCopy }: {
  initial: PublicDraw | null;
  initialOffline: boolean;
  statusUrl: string;
  displayCopy: StageDisplayCopy;
  copy: { idle: string; brand: string; offline: string; ticket: string };
}) {
  const stage = useRef<HTMLElement>(null);
  const [presenting, setPresenting] = useState(false);
  const [run, setRun] = useState(0);
  const [draw, setDraw] = useState(initial);
  const [offline, setOffline] = useState(initialOffline);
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
  return (
    <section ref={stage} className="tc-stage" data-stage-screen data-presenting={presenting ? "true" : "false"}>
      {!presenting && <StageDisplay getStage={() => stage.current} copy={displayCopy} />}
      {offline ? <div className="tc-stage-idle"><p role="status">{copy.offline}</p></div> : draw ? (
        <div key={`${draw.id}:${run}`} className="tc-stage-reveal" data-stage-reveal aria-live="polite">
          <div className="tc-stage-foil" aria-hidden="true">
            <div className="tc-stage-foil-top" />
            <div className="tc-stage-foil-body">
              <span className="tc-stage-wordmark">TRACACON</span>
              <svg className="tc-stage-pack-mark" viewBox="0 0 100 100" fill="none" focusable="false">
                <path d="M25 29l29-13 25 57-29 13z" fill="#c6aafb" stroke="#181332" strokeWidth="4" />
                <path d="M25 19h36a6 6 0 0 1 6 6v52a6 6 0 0 1-6 6H25a6 6 0 0 1-6-6V25a6 6 0 0 1 6-6z" fill="#f3d683" stroke="#181332" strokeWidth="4" />
                <path d="M43 32l4 14 14 4-14 4-4 14-4-14-14-4 14-4z" fill="#181332" />
              </svg>
              <span className="tc-stage-foil-series">LUCKY PACK</span>
            </div>
          </div>
          <div className="tc-stage-card" data-stage-card>
            <div className="tc-stage-card-inner">
              <p className="tc-stage-ticket-caption">{copy.ticket}</p>
              <strong className="tc-stage-draw-number" data-stage-number>{draw.number}</strong>
              <p className="tc-stage-prize">{draw.prize}</p>
            </div>
          </div>
        </div>
      ) : <div className="tc-stage-idle">
        <p className="tc-stage-wordmark">{copy.brand}</p>
        <p>{copy.idle}</p>
      </div>}
    </section>
  );
}
