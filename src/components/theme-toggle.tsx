"use client";

import { useState, useSyncExternalStore } from "react";
import { MoonIcon, SunIcon } from "./icons";
import { THEME_COLOR, THEME_COOKIE, type Theme } from "@/lib/theme";

function current(): Theme {
  const set = document.documentElement.dataset.theme;
  return set === "light" ? "light" : "dark"; // ohne eigene Wahl: Nachtmodus wie tracacon.de
}

const subscribeNone = () => () => {};

// Knopf oben in der Kopfzeile: Sonne = zum Tagmodus wechseln, Mond = zum Nachtmodus wechseln
export function ThemeToggle({ labels }: { labels: { toLight: string; toDark: string } }) {
  const [chosen, setTheme] = useState<Theme | null>(null);
  // Auf dem Server unbekannt (null), im Browser aus data-theme gelesen
  const detected = useSyncExternalStore(subscribeNone, current, () => null);
  const theme = chosen ?? detected;

  const next: Theme = theme === "light" ? "dark" : "light";

  return (
    <button
      type="button"
      onClick={() => {
        document.documentElement.dataset.theme = next;
        document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
        document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", THEME_COLOR[next]));
        setTheme(next);
      }}
      aria-label={next === "light" ? labels.toLight : labels.toDark}
      title={next === "light" ? labels.toLight : labels.toDark}
      className="rounded-lg p-1.5 text-cream hover:text-brand-ink"
    >
      {theme === "light" ? <MoonIcon className="size-[24px]" /> : <SunIcon className="size-[24px]" />}
    </button>
  );
}
