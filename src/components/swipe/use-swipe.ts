"use client";

import { useEffect, useRef } from "react";
import { tick } from "@/lib/haptic";
import { EDGE, swipeCommit } from "@/lib/swipe";

/** Merker am Ereignis: ein Bereich hat das Wischen schon übernommen bzw. bewegt sich schon mit */
const HANDLED = "__tracaconSwipe";
const MOVED = "__tracaconSwipeMoved";

/** Wohin der neue Inhalt hereingleiten soll (nach einem Wischen), je Bereich */
let entering: { scope: string; dir: "next" | "prev"; at: number } | null = null;

/** Stellen, an denen Wischen etwas anderes bedeutet (Eingabe, Kamera, Fenster) */
function ignored(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('input, textarea, select, video, canvas, [contenteditable="true"], [data-no-swipe], [role="dialog"], [aria-modal="true"]'));
}

/** Nächster seitlich verschiebbarer Bereich unter dem Finger (z. B. Bilder eines Beitrags) */
function scroller(target: EventTarget | null): HTMLElement | null {
  let el = target instanceof Element ? target : null;
  while (el && el !== document.body) {
    if (el instanceof HTMLElement && el.scrollWidth > el.clientWidth + 2) {
      const ox = getComputedStyle(el).overflowX;
      if (ox === "auto" || ox === "scroll") return el;
    }
    el = el.parentElement;
  }
  return null;
}

/** Kann dieser Bereich in die Wischrichtung noch weiter? Dann wischt man in ihm, nicht die Seite */
function canScroll(el: HTMLElement, dx: number): boolean {
  const left = Math.abs(el.scrollLeft);
  const max = el.scrollWidth - el.clientWidth;
  return dx < 0 ? left < max - 2 : left > 2;
}

const EASE = "cubic-bezier(0.22, 0.61, 0.36, 1)";

function setStyle(el: HTMLElement, transform: string, opacity: string, transition: string) {
  el.style.transition = transition;
  el.style.transform = transform;
  el.style.opacity = opacity;
}

function clear(el: HTMLElement) {
  el.style.transition = "";
  el.style.transform = "";
  el.style.opacity = "";
  el.style.willChange = "";
}

export type SwipeOptions = {
  /** Name des Bereichs (für das Hereingleiten des neuen Inhalts) */
  scope: string;
  /** Richtung umsetzen; true = erledigt (dann bleibt das Wischen für andere Bereiche unbeachtet) */
  onSwipe: (dir: "next" | "prev") => boolean;
  /** Gibt es in diese Richtung ein Ziel? */
  canMove: (dir: "next" | "prev") => boolean;
  /** Element, das beim Ziehen mit dem Finger mitgeht */
  moving: () => HTMLElement | null;
  /** Nur Berührungen, die unterhalb dieses Elements beginnen (z. B. ab der Reiterleiste) */
  below?: { current: HTMLElement | null };
  /** Vor anderen Wischbereichen zum Zug kommen (innere Bereiche wie Reiter) */
  first?: boolean;
  /** Am Ende der Reihe gummiartig nachgeben (nur der äußerste Bereich, sonst doppelt) */
  spring?: boolean;
};

/**
 * Wischen über die ganze Fläche, wie bei Instagram: Der Inhalt folgt dem Finger, gleitet beim
 * Loslassen hinaus, der neue Bereich gleitet von der anderen Seite herein, dazu ein feines Klicken.
 */
export function useSwipe(options: SwipeOptions) {
  const opts = useRef(options);
  useEffect(() => {
    opts.current = options;
  });

  useEffect(() => {
    const capture = Boolean(opts.current.first);
    let start: { x: number; y: number; t: number; inner: HTMLElement | null } | null = null;
    let last = { x: 0, t: 0, v: 0 };
    let horizontal = false;
    let shown: HTMLElement | null = null;

    const back = () => {
      if (shown) {
        const s = shown;
        setStyle(s, "", "", `transform 220ms ${EASE}, opacity 220ms ${EASE}`);
        window.setTimeout(() => clear(s), 240);
      }
      shown = null;
    };
    const reset = () => {
      back();
      start = null;
      horizontal = false;
    };

    const onStart = (e: TouchEvent) => {
      start = null;
      horizontal = false;
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      if (t.clientX < EDGE || t.clientX > window.innerWidth - EDGE || ignored(e.target)) return;
      const below = opts.current.below?.current;
      if (opts.current.below && (!below || t.clientY < below.getBoundingClientRect().top)) return;
      start = { x: t.clientX, y: t.clientY, t: performance.now(), inner: scroller(e.target) };
      last = { x: t.clientX, t: start.t, v: 0 };
    };

    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const t = e.touches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      const now = performance.now();
      if (now > last.t) last = { x: t.clientX, t: now, v: (t.clientX - last.x) / (now - last.t) };
      if (!horizontal) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
          start = null; // Scrollen
          return;
        }
        if (Math.abs(dx) < 10) return;
        // In Bildreihen o. Ä. erst bis zum Ende wischen, danach geht es zum nächsten Bereich
        if (start.inner && canScroll(start.inner, dx)) {
          start = null;
          return;
        }
        horizontal = true;
      }
      const dir = dx < 0 ? "next" : "prev";
      const rec = e as unknown as Record<string, unknown>;
      const able = opts.current.canMove(dir);
      if (rec[MOVED] || (!able && !opts.current.spring)) {
        if (shown) back();
        return;
      }
      const target = opts.current.moving();
      if (!target) return;
      if (able) rec[MOVED] = true;
      // Seitlich gewischt: nicht gleichzeitig hoch und runter scrollen
      if (e.cancelable) e.preventDefault();
      shown = target;
      target.style.willChange = "transform, opacity";
      // Mit dem Finger mitgehen; gibt es dort nichts mehr, nur gummiartig ein Stück
      const x = able ? dx : dx * 0.15;
      const fade = able ? 1 - Math.min(0.35, (Math.abs(dx) / window.innerWidth) * 0.5) : 1;
      setStyle(target, `translate3d(${Math.round(x)}px,0,0)`, String(fade), "none");
    };

    const onEnd = (e: TouchEvent) => {
      if (!start || !horizontal) return reset();
      const t = e.changedTouches[0];
      const dx = t.clientX - start.x;
      const dir = swipeCommit(dx, last.v, window.innerWidth);
      const rec = e as unknown as Record<string, unknown>;
      if (dir && !rec[HANDLED] && opts.current.canMove(dir) && opts.current.onSwipe(dir)) {
        rec[HANDLED] = true;
        tick();
        entering = { scope: opts.current.scope, dir, at: Date.now() };
        // Aktuellen Inhalt hinausgleiten lassen; der neue gleitet herein (useSwipeEnter)
        const s = shown ?? opts.current.moving();
        if (s) {
          const out = dir === "next" ? -window.innerWidth : window.innerWidth;
          setStyle(s, `translate3d(${out * 0.6}px,0,0)`, "0", `transform 170ms ${EASE}, opacity 170ms ${EASE}`);
          // Falls der neue Inhalt ausbleibt (z. B. Fehler): nach kurzer Zeit zurück
          window.setTimeout(() => {
            if (entering && Date.now() - entering.at > 1400 && s.style.opacity === "0") {
              entering = null;
              setStyle(s, "", "", `transform 200ms ${EASE}, opacity 200ms ${EASE}`);
              window.setTimeout(() => clear(s), 220);
            }
          }, 1500);
        }
        shown = null;
        start = null;
        horizontal = false;
        return;
      }
      reset();
    };

    const passive = { passive: true, capture };
    const active = { passive: false, capture };
    document.addEventListener("touchstart", onStart, passive);
    document.addEventListener("touchmove", onMove, active);
    document.addEventListener("touchend", onEnd, passive);
    document.addEventListener("touchcancel", reset, passive);
    return () => {
      document.removeEventListener("touchstart", onStart, passive);
      document.removeEventListener("touchmove", onMove, active);
      document.removeEventListener("touchend", onEnd, passive);
      document.removeEventListener("touchcancel", reset, passive);
    };
  }, []);
}

/**
 * Nach dem Wechsel (neue Seite bzw. neuer Reiter): Inhalt von der Seite hereingleiten lassen,
 * aus der gewischt wurde. `key` ändert sich mit jedem Wechsel.
 */
export function useSwipeEnter(scope: string, key: string, el: () => HTMLElement | null) {
  const getEl = useRef(el);
  useEffect(() => {
    getEl.current = el;
  });
  useEffect(() => {
    const target = getEl.current();
    if (!target || !entering || entering.scope !== scope || Date.now() - entering.at > 3000) return;
    const from = entering.dir === "next" ? 1 : -1;
    entering = null;
    setStyle(target, `translate3d(${from * Math.round(window.innerWidth * 0.35)}px,0,0)`, "0", "none");
    void target.offsetWidth; // Startlage übernehmen, dann gleiten
    setStyle(target, "translate3d(0,0,0)", "1", `transform 240ms ${EASE}, opacity 200ms ${EASE}`);
    const done = window.setTimeout(() => clear(target), 260);
    return () => window.clearTimeout(done);
  }, [scope, key]);
}
