"use client";

import { useEffect, useId, useRef, useState } from "react";
import { heartWave, settleHeart, type HeartState } from "@/lib/motion";

const HEART = "M12 20.5s-7.5-4.6-9.3-9.2C1.5 8 3.6 4.5 7.1 4.5c2 0 3.6 1.1 4.9 2.9 1.3-1.8 2.9-2.9 4.9-2.9 3.5 0 5.6 3.5 4.4 6.8-1.8 4.6-9.3 9.2-9.3 9.2z";

/**
 * Herz, das sich beim Antippen wie ein Glas füllt, schwappt und zur Ruhe kommt.
 * Gleiche Form und Farbe wie HeartIcon. Beim Laden der Seite steht es still.
 */
export function LiquidHeart({ filled, className = "size-6" }: { filled: boolean; className?: string }) {
  const clip = `herz-${useId().replace(/\W/g, "")}`;
  // Nur der erste Stand kommt von React, danach zeichnet die Bewegung selbst
  const [start] = useState(() => ({ filled, d: heartWave(filled ? 1 : 0, 0, 0) }));
  const wave = useRef<SVGPathElement>(null);
  const state = useRef<HeartState>({ level: start.filled ? 1 : 0, speed: 0, amp: 0, phase: 0 });

  useEffect(() => {
    const goal = filled ? 1 : 0;
    const s = state.current;
    if (s.level === goal && s.amp === 0) return;
    const draw = () => wave.current?.setAttribute("d", heartWave(s.level, s.amp, s.phase));
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      Object.assign(s, { level: goal, speed: 0, amp: 0 });
      draw();
      return;
    }
    s.amp = 2.2;
    let last = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const done = settleHeart(s, goal, now - last);
      last = now;
      draw();
      if (!done) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [filled]);

  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <clipPath id={clip}><path d={HEART} /></clipPath>
      <g clipPath={`url(#${clip})`}><path ref={wave} d={start.d} stroke="none" className="fill-danger" /></g>
      <path d={HEART} />
    </svg>
  );
}
