"use client";

import { useEffect, useRef } from "react";
import { pillTransition } from "@/lib/motion";

/**
 * Gleitende Markierung hinter dem gewählten Reiter. Steht als erstes Kind in einer Leiste (position: relative),
 * deren gewählter Link aria-current="page" trägt. Ohne Skript bleibt die normale Hervorhebung des Links.
 * active = Kennung des gewählten Reiters; icon = kleine Markierung nur hinter dem Symbol (untere Leiste).
 */
export function TabPill({ active, icon = false }: { active: string | null; icon?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const place = useRef<((target: Element | null, glide: boolean) => void) | null>(null);

  useEffect(() => {
    const pill = ref.current;
    const bar = pill?.parentElement;
    if (!pill || !bar) return;
    let left: number | null = null;
    let back: ReturnType<typeof setTimeout> | undefined;
    const current = () => bar.querySelector(":scope > a[aria-current='page']");
    place.current = (target, glide) => {
      clearTimeout(back);
      if (!(target instanceof HTMLElement)) {
        left = null;
        delete bar.dataset.pill;
        return;
      }
      const width = icon ? Math.min(56, target.offsetWidth) : target.offsetWidth;
      const x = target.offsetLeft + (target.offsetWidth - width) / 2;
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (left === null || !glide || calm) pill.style.transition = "none";
      else if (x !== left) pill.style.transition = pillTransition(left, x);
      pill.style.left = `${x}px`;
      pill.style.right = `${bar.clientWidth - x - width}px`;
      left = x;
      bar.dataset.pill = "an";
    };
    // Schon beim Antippen losgleiten, nicht erst wenn die Seite da ist
    const tap = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element).closest("a");
      if (!link || link.parentElement !== bar) return;
      place.current?.(link, true);
      // Falls der Wechsel nicht klappt: zurück zum wirklich gewählten Reiter
      back = setTimeout(() => place.current?.(current(), true), 8000);
    };
    bar.addEventListener("click", tap);
    let width = bar.clientWidth;
    const resize = new ResizeObserver(() => {
      if (bar.clientWidth === width) return;
      width = bar.clientWidth;
      place.current?.(current(), false);
    });
    resize.observe(bar);
    return () => {
      clearTimeout(back);
      bar.removeEventListener("click", tap);
      resize.disconnect();
      delete bar.dataset.pill;
    };
  }, [icon]);

  useEffect(() => {
    place.current?.(ref.current?.parentElement?.querySelector(":scope > a[aria-current='page']") ?? null, true);
  }, [active, icon]);

  return <span ref={ref} aria-hidden className={icon ? "tab-pill tab-pill-icon" : "tab-pill"} />;
}
