"use client";

import { useEffect } from "react";
import { Link } from "@/i18n/navigation";
import { tourIframeSrc } from "@/lib/tour-stand-link";

/**
 * Der 3D-Rundgang füllt den ganzen Bildschirm und liegt über Kopf- und Fußleiste der App.
 * Solange er offen ist, scrollt die Seite dahinter nicht: Wischen gehört allein dem Laufen und Umsehen.
 */
export function TourFrame({
  title,
  backHref,
  backLabel,
  eventId,
  locale,
  initialStand = null,
  world = false,
}: {
  title: string;
  backHref: string;
  backLabel: string;
  eventId: string;
  locale: string;
  initialStand?: number | null;
  /** TRACACON WORLD: Nach der Figur kommt die Map-Auswahl. */
  world?: boolean;
}) {
  // Termin, Sprache und optional öffentliche Standnummer braucht das Spiel für Stände und Zielweg.
  const src = tourIframeSrc(eventId, locale, initialStand, world);
  useEffect(() => {
    const targets = [document.documentElement, document.body];
    const before = targets.map((el) => [el.style.overflow, el.style.overscrollBehavior] as const);
    for (const el of targets) {
      el.style.overflow = "hidden";
      el.style.overscrollBehavior = "none";
    }
    return () => {
      targets.forEach((el, i) => {
        el.style.overflow = before[i][0];
        el.style.overscrollBehavior = before[i][1];
      });
    };
  }, []);

  return (
    <div data-no-nav-gesture data-no-swipe className="fixed inset-0 z-[1000] flex touch-none flex-col bg-[#120d17] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <Link
        href={backHref}
        aria-label={backLabel}
        title={backLabel}
        className="absolute left-2 top-[calc(env(safe-area-inset-top)+5px)] z-10 grid size-[42px] place-items-center rounded-[14px] bg-[#120d17] text-[#fbf8f3] no-underline transition hover:text-[#5ce5e9]"
      >
        <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
      </Link>
      <iframe title={title} src={src} allow="fullscreen; camera 'self'" className="block min-h-0 w-full flex-1 border-0" />
    </div>
  );
}
