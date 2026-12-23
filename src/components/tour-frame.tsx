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
}: {
  title: string;
  backHref: string;
  backLabel: string;
  eventId: string;
  locale: string;
  initialStand?: number | null;
}) {
  // Termin, Sprache und optional öffentliche Standnummer braucht das Spiel für Stände und Zielweg.
  const src = tourIframeSrc(eventId, locale, initialStand);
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
        className="flex min-h-11 flex-none items-center border-b border-white/10 px-4 text-sm font-bold text-[#fbf8f3] no-underline transition hover:text-[#5ce5e9]"
      >
        ← {backLabel}
      </Link>
      <iframe title={title} src={src} allow="fullscreen; camera 'self'" className="block min-h-0 w-full flex-1 border-0" />
    </div>
  );
}
