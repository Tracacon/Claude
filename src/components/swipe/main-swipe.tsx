"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { usePathname, useRouter } from "@/i18n/navigation";
import { mainIndex, neighbor } from "@/lib/swipe";
import { useSwipe, useSwipeEnter } from "./use-swipe";

/**
 * Wischen zwischen den Hauptbereichen der unteren Leiste (Start · Termine · Scanner · Marktplatz · Profil).
 * Nur auf genau diesen Seiten, nicht auf Unterseiten wie einem einzelnen Inserat.
 */
export function MainSwipe({ hrefs }: { hrefs: string[] }) {
  const pathname = usePathname();
  const router = useRouter();
  const query = useSearchParams().toString();
  const current = mainIndex(pathname + (query ? "?" + query : ""), hrefs);

  // Nachbarn schon vorladen, damit das Wechseln sofort geht
  useEffect(() => {
    for (const d of ["next", "prev"] as const) {
      const h = neighbor(hrefs, current, d);
      if (h) router.prefetch(h);
    }
  }, [current, hrefs, router]);

  useSwipe({
    scope: "main",
    onSwipe: (dir) => {
      const h = neighbor(hrefs, current, dir);
      if (!h) return false;
      router.push(h);
      return true;
    },
    canMove: (dir) => neighbor(hrefs, current, dir) !== null,
    moving: () => (current >= 0 ? document.querySelector("main") : null),
    spring: true,
  });
  // Neue Seite von der Seite hereingleiten lassen
  useSwipeEnter("main", pathname, () => document.querySelector("main"));
  return null;
}
