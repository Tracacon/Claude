"use client";

import { useEffect, useRef, type RefObject } from "react";
import { EDGE, swipeDirection } from "@/lib/swipe";

/** Merker am Ereignis: ein Bereich hat das Wischen schon übernommen bzw. bewegt sich schon mit */
const HANDLED = "__tracaconSwipe";
const MOVED = "__tracaconSwipeMoved";

/** Stellen, an denen Wischen etwas anderes bedeutet (Eingabe, Karussell, Kamera, Fenster) */
function ignored(target: EventTarget | null): boolean {
  let el = target instanceof Element ? target : null;
  while (el && el !== document.body) {
    if (el.matches('input, textarea, select, video, canvas, [contenteditable="true"], [data-no-swipe], [role="dialog"], [aria-modal="true"]')) return true;
    if (el instanceof HTMLElement && el.scrollWidth > el.clientWidth + 2) {
      const ox = getComputedStyle(el).overflowX;
      if (ox === "auto" || ox === "scroll") return true;
    }
    el = el.parentElement;
  }
  return false;
}

export type SwipeOptions = {
  /** Richtung umsetzen; true = erledigt (dann bleibt das Wischen für andere Bereiche unbeachtet) */
  onSwipe: (dir: "next" | "prev") => boolean;
  /** Gibt es in diese Richtung ein Ziel? */
  canMove: (dir: "next" | "prev") => boolean;
  /** Element, das beim Ziehen ein Stück mit dem Finger mitgeht */
  moving: () => HTMLElement | null;
  /** Nur Berührungen, die unterhalb dieses Elements beginnen (z. B. ab der Reiterleiste) */
  below?: RefObject<HTMLElement | null>;
  /** Vor anderen Wischbereichen zum Zug kommen (innere Bereiche wie Reiter) */
  first?: boolean;
  /** Am Ende der Reihe kurz federn (nur der äußerste Bereich, sonst federt es doppelt) */
  spring?: boolean;
};

/** Wischen auf der ganzen Seite erkennen (mit Rücksicht auf Scrollen, Eingabefelder und Karussells) */
export function useSwipe(options: SwipeOptions) {
  const opts = useRef(options);
  // Immer die neuesten Angaben verwenden (z. B. nach dem Wechsel auf einen anderen Reiter)
  useEffect(() => {
    opts.current = options;
  });

  useEffect(() => {
    const capture = Boolean(opts.current.first);
    let start: { x: number; y: number; t: number } | null = null;
    let horizontal = false;
    let shown: HTMLElement | null = null;

    const reset = () => {
      if (shown) {
        const s = shown;
        s.style.transition = "transform 180ms ease-out";
        s.style.transform = "";
        window.setTimeout(() => {
          s.style.transition = "";
          s.style.willChange = "";
        }, 200);
      }
      shown = null;
      start = null;
      horizontal = false;
    };

    const onStart = (e: TouchEvent) => {
      start = null;
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      if (t.clientX < EDGE || t.clientX > window.innerWidth - EDGE || ignored(e.target)) return;
      const below = opts.current.below?.current;
      if (opts.current.below && (!below || t.clientY < below.getBoundingClientRect().top)) return;
      start = { x: t.clientX, y: t.clientY, t: performance.now() };
      horizontal = false;
    };

    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const t = e.touches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      if (!horizontal) {
        if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
          start = null; // Scrollen
          return;
        }
        if (Math.abs(dx) < 14) return;
        horizontal = true;
      }
      const dir = dx < 0 ? "next" : "prev";
      const rec = e as unknown as Record<string, unknown>;
      const able = opts.current.canMove(dir);
      // Ein anderer Bereich bewegt sich schon mit: dann nicht zusätzlich
      if (rec[MOVED] || (!able && !opts.current.spring)) {
        if (shown) shown.style.transform = "";
        return;
      }
      if (able) rec[MOVED] = true;
      const target = opts.current.moving();
      if (!target) return;
      shown = target;
      target.style.transition = "none";
      target.style.willChange = "transform";
      // Gibt es in diese Richtung nichts mehr, nur ein kleines Federn
      target.style.transform = `translateX(${Math.round(dx * (able ? 0.35 : 0.08))}px)`;
    };

    const onEnd = (e: TouchEvent) => {
      if (!start) return reset();
      const t = e.changedTouches[0];
      const dir = swipeDirection(t.clientX - start.x, t.clientY - start.y, performance.now() - start.t, window.innerWidth);
      const rec = e as unknown as Record<string, unknown>;
      if (dir && !rec[HANDLED] && opts.current.onSwipe(dir)) rec[HANDLED] = true;
      reset();
    };

    const o = { passive: true, capture };
    document.addEventListener("touchstart", onStart, o);
    document.addEventListener("touchmove", onMove, o);
    document.addEventListener("touchend", onEnd, o);
    document.addEventListener("touchcancel", reset, o);
    return () => {
      document.removeEventListener("touchstart", onStart, o);
      document.removeEventListener("touchmove", onMove, o);
      document.removeEventListener("touchend", onEnd, o);
      document.removeEventListener("touchcancel", reset, o);
    };
  }, []);
}
