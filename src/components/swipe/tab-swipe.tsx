"use client";

import { useRef, type ReactNode } from "react";
import { useRouter } from "@/i18n/navigation";
import { neighbor } from "@/lib/swipe";
import { useSwipe, useSwipeEnter } from "./use-swipe";

/**
 * Eigener Wischbereich für Reiter (z. B. im Profil: Beiträge · Sammlung · Inserate · Abzeichen).
 * Gilt für den Reiterinhalt. Am ersten/letzten Reiter bleibt man im Profil;
 * oberhalb der Reiter kann weiterhin zwischen Hauptbereichen gewischt werden.
 */
export function TabSwipe({ hrefs, current, children, className }: { hrefs: string[]; current: number; children: ReactNode; className?: string }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  // Wischbereich: alles ab der Reiterleiste nach unten (auch leere Fläche darunter)
  useSwipe({
    scope: "tabs",
    onSwipe: (dir) => {
      const h = neighbor(hrefs, current, dir);
      if (!h) return false;
      router.push(h, { scroll: false });
      return true;
    },
    canMove: (dir) => neighbor(hrefs, current, dir) !== null,
    moving: () => box.current,
    below: box,
    first: true,
    spring: false,
  });
  useSwipeEnter("tabs", String(current), () => box.current);
  return (
    <div ref={box} data-tab-swipe className={className}>
      {children}
    </div>
  );
}
