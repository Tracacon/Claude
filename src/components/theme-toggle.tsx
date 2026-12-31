"use client";

import { useEffect, useState } from "react";
import { MoonIcon, SunIcon } from "./icons";
import { THEME_COLOR, THEME_COOKIE, type Theme } from "@/lib/theme";

function current(): Theme {
  const set = document.documentElement.dataset.theme;
  if (set === "light" || set === "dark") return set;
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

/** Aktuelle Ansicht und Umschalten (merkt sich die Wahl im Cookie) */
function useTheme() {
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const sync = () => setTheme(current());
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  const next: Theme = theme === "light" ? "dark" : "light";
  const toggle = () => {
    document.documentElement.dataset.theme = next;
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", THEME_COLOR[next]));
    setTheme(next);
  };
  return { theme, next, toggle };
}

/** Zeile „Dunkle Ansicht“ im Profilmenü: ganze Zeile antippen, der Schalter zeigt den Stand */
export function ThemeRow({ label }: { label: string }) {
  const { theme, toggle } = useTheme();
  const dark = theme === "dark";
  return (
    <button type="button" role="switch" aria-checked={dark} onClick={toggle} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-2.5 py-1.5 text-left text-sm font-bold outline-offset-[-2px] hover:bg-tint/5 focus-visible:outline-2 focus-visible:outline-brand-ink">
      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand/12 text-brand-ink"><MoonIcon className="size-5" /></span>
      <span className="min-w-0 flex-1">{label}</span>
      <span aria-hidden className={`flex h-7 w-12 shrink-0 items-center rounded-full border-2 px-0.5 ${dark ? "border-ink bg-brand" : "border-line bg-tint/10"}`}>
        <span className={`size-5 rounded-full transition-transform motion-reduce:transition-none ${dark ? "translate-x-5 bg-on-brand" : "bg-cream/70"}`} />
      </span>
    </button>
  );
}

// Knopf oben in der Kopfzeile: Sonne = zum Tagmodus wechseln, Mond = zum Nachtmodus wechseln
export function ThemeToggle({ labels }: { labels: { toLight: string; toDark: string } }) {
  const { theme, next, toggle } = useTheme();
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={next === "light" ? labels.toLight : labels.toDark}
      title={next === "light" ? labels.toLight : labels.toDark}
      className="rounded-lg p-1.5 text-cream hover:text-brand-ink"
    >
      {theme === "light" ? <MoonIcon className="size-[24px]" /> : <SunIcon className="size-[24px]" />}
    </button>
  );
}
