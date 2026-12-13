"use client";

import { useEffect } from "react";
import { Link } from "@/i18n/navigation";

/**
 * Der 3D-Rundgang füllt den ganzen Bildschirm und liegt über Kopf- und Fußleiste der App.
 * Solange er offen ist, scrollt die Seite dahinter nicht: Wischen gehört allein dem Laufen und Umsehen.
 */
export function TourFrame({ title, backHref, backLabel, eventId, locale }: { title: string; backHref: string; backLabel: string; eventId: string; locale: string }) {
  // Termin und Sprache braucht das Spiel für die Händlerstände und den Weg in deren Shop in der App.
  const src = `/rundgang-das-k/index.html?termin=${encodeURIComponent(eventId)}&sprache=${encodeURIComponent(locale)}`;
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
    <div className="fixed inset-0 z-[1000] flex touch-none flex-col bg-[#10191e] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <Link
        href={backHref}
        className="flex min-h-10 flex-none items-center px-4 text-sm font-bold text-white/90 no-underline hover:text-white"
      >
        ← {backLabel}
      </Link>
      <iframe title={title} src={src} allow="fullscreen; camera 'self'" className="block min-h-0 w-full flex-1 border-0" />
    </div>
  );
}
