"use client";

import { useEffect, useRef, useState } from "react";
import type { PublicDraw } from "@/lib/event-pass/model";
import { StageDisplay, type StageDisplayCopy } from "./stage-display";
import styles from "./stage.module.css";

export function StageScreen({ initial, initialOffline, statusUrl, copy, displayCopy }: {
  initial: PublicDraw | null;
  initialOffline: boolean;
  statusUrl: string;
  displayCopy: StageDisplayCopy;
  copy: { idle: string; brand: string; offline: string; ticket: string };
}) {
  const stage = useRef<HTMLElement>(null);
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
  return (
    <section ref={stage} className={styles.screen}>
      <StageDisplay getStage={() => stage.current} copy={displayCopy} />
      <p className={styles.brand}>{copy.brand}</p>
      {offline ? <p role="status" className={styles.wait}>{copy.offline}</p> : draw ? (
        <div key={draw.id} className={styles.reveal} aria-live="polite">
          <div className={styles.pack} aria-hidden="true">
            <span>TRACACON</span><strong>✦</strong><small>LUCKY PACK</small>
          </div>
          <div className={styles.card}>
            <p>{draw.prize}</p>
            <strong aria-label={`${copy.ticket} ${draw.number}`}>{draw.number}</strong>
          </div>
        </div>
      ) : <p className={styles.wait}>{copy.idle}</p>}
    </section>
  );
}
