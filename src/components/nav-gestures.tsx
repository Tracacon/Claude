"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { useBack } from "@/lib/use-back";

import { EDGE } from "@/lib/swipe"; // gemeinsamer Rand für Zurück und Hauptbereiche
const BACK_AT = 80; // ab dieser Strecke gilt das Wischen als „Zurück“
const PULL_AT = 70; // ab dieser Strecke (nach Dämpfung) wird neu geladen
const PULL_MAX = 110;

/** Hier keine Gesten: Binder (Karten ziehen, umblättern), Zuschneiden, Eingabefelder, offene Fenster. */
const BLOCKED = '[data-no-nav-gesture],[data-no-swipe],video,canvas,input,textarea,select,[contenteditable="true"],dialog, [role="dialog"],[aria-modal="true"]';

/** Liegt der Finger in einem eigenen Bereich, der selbst nach oben gescrollt ist? Dann nicht neu laden. */
function innerScrolled(el: Element | null) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.id === "app-scroll") continue; // die Seite selbst, kein eigener Bereich
    if (n.scrollTop > 0) {
      const oy = getComputedStyle(n).overflowY;
      if (oy === "auto" || oy === "scroll") return true;
    }
  }
  return false;
}

/** Wie weit die Seite gescrollt ist (am Handy scrollt ein eigener Bereich, am Computer das Fenster). */
function pageScrollTop() {
  return Math.max(window.scrollY, document.getElementById("app-scroll")?.scrollTop ?? 0);
}

/** iPhone im normalen Safari-Tab: Dort hat Safari schon eine eigene Wisch-Geste am Rand. */
function iosBrowserTab() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  return ios && !standalone;
}

/**
 * Gesten wie in Instagram:
 * - vom linken Rand nach rechts wischen = Zurück (dieselbe Regel wie der Pfeil oben links)
 * - ganz oben nach unten ziehen = Seite neu laden
 */
export function NavGestures({ refreshLabel, backLabel }: { refreshLabel: string; backLabel: string }) {
  const { canGoBack, goBack } = useBack();
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [pull, setPull] = useState(0);
  const [swipe, setSwipe] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const latest = useRef({ canGoBack, goBack });
  useEffect(() => {
    latest.current = { canGoBack, goBack };
  });

  useEffect(() => {
    let start: { x: number; y: number; target: Element | null } | null = null;
    let mode: "back" | "pull" | "none" | null = null;
    let distance = 0;
    const allowBackSwipe = !iosBrowserTab();

    const reset = () => {
      start = null;
      mode = null;
      distance = 0;
      setPull(0);
      setSwipe(0);
    };

    const onStart = (e: TouchEvent) => {
      reset();
      if (e.touches.length !== 1) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest(BLOCKED) || document.querySelector('[aria-modal="true"]')) return;
      const t = e.touches[0];
      start = { x: t.clientX, y: t.clientY, target };
    };

    const onMove = (e: TouchEvent) => {
      if (!start || mode === "none") return;
      const t = e.touches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      if (mode === null) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (allowBackSwipe && latest.current.canGoBack && start.x <= EDGE && dx > 0 && dx > Math.abs(dy) * 1.3) mode = "back";
        else if (pageScrollTop() <= 0 && dy > 0 && dy > Math.abs(dx) * 1.3 && !innerScrolled(start.target)) mode = "pull";
        else {
          mode = "none";
          return;
        }
      }
      if (e.cancelable) e.preventDefault();
      if (mode === "back") {
        distance = Math.max(0, dx);
        setSwipe(Math.min(distance, 140));
      } else {
        distance = Math.min(PULL_MAX, Math.max(0, dy) * 0.5);
        setPull(distance);
      }
    };

    const onEnd = () => {
      if (mode === "back" && distance >= BACK_AT) latest.current.goBack();
      if (mode === "pull" && distance >= PULL_AT) {
        setSpinning(true);
        startRefresh(() => router.refresh());
        window.setTimeout(() => setSpinning(false), 700);
      }
      reset();
    };

    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd);
    document.addEventListener("touchcancel", reset);
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", reset);
    };
  }, [router]);

  const busy = refreshing || spinning;
  const pullShown = busy ? PULL_AT : pull;

  return (
    <>
      {(pullShown > 0 || busy) && (
        <div
          aria-hidden={!busy}
          role={busy ? "status" : undefined}
          aria-label={busy ? refreshLabel : undefined}
          className="pointer-events-none fixed inset-x-0 z-40 flex justify-center"
          style={{ top: `calc(env(safe-area-inset-top) + ${pullShown - 36}px)` }}
        >
          <span className="grid size-9 place-items-center rounded-full border border-line bg-night-2 shadow-lg">
            <svg
              viewBox="0 0 24 24"
              className={`size-5 text-brand-ink ${busy ? "animate-spin" : ""}`}
              style={busy ? undefined : { transform: `rotate(${(pull / PULL_AT) * 270}deg)`, opacity: Math.min(1, pull / PULL_AT) }}
              fill="none"
              stroke="currentColor"
              strokeWidth={2.4}
              strokeLinecap="round"
            >
              <path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" />
            </svg>
          </span>
        </div>
      )}
      {swipe > 0 && (
        <div aria-hidden className="pointer-events-none fixed inset-y-0 left-0 z-40 flex items-center">
          <span
            className={`grid size-10 place-items-center rounded-full shadow-lg transition-colors ${swipe >= BACK_AT ? "bg-brand text-on-brand" : "border border-line bg-night-2 text-cream"}`}
            style={{ transform: `translateX(${Math.min(swipe, 140) * 0.5 - 20}px)` }}
            title={backLabel}
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </span>
        </div>
      )}
    </>
  );
}
