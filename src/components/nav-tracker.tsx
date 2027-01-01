"use client";

import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { usePathname } from "@/i18n/navigation";
import { clearFeed } from "@/lib/feed-memory";
import { clearLikes } from "@/lib/like-memory";
import { readTrail, writeTrail } from "@/lib/nav-history";
import { beginReturn, cancelReturn, isReturning, rememberScroll, restoreScroll, startAtTop, storeScroll } from "@/lib/scroll-memory";

type TaggedState = Record<string, unknown> & { __tc?: number };

/** Adresse → App-Pfad mit Suchteil, ohne Sprachkürzel (z. B. "/de/profil?tab=sammlung" → "/profil?tab=sammlung"). */
function appPath(url: string | URL | null | undefined) {
  const u = new URL(url ?? window.location.href, window.location.href);
  const path = u.pathname.replace(/^\/(de|en)(?=\/|$)/, "") || "/";
  return path + u.search + u.hash;
}

function withIndex(data: unknown, pos: number): TaggedState {
  return { ...(data && typeof data === "object" ? (data as TaggedState) : {}), __tc: pos };
}

let installed = false;
/** Seite, die gerade wirklich angezeigt wird (Pfad und Suchteil) */
let shown = "";
const addressKey = () => pageKey(appPath(null).split(/[?#]/)[0], new URLSearchParams(window.location.search).toString());
const pageKey = (path: string, query: string) => `${path}?${query}`;

/** Einmal pro Seite: Verlauf mitschreiben (bleibt aktiv, solange die App offen ist). */
function install() {
  if (installed) return;
  installed = true;
  const native = { push: window.history.pushState, replace: window.history.replaceState };

  // Aktuelle Seite in die Spur aufnehmen (nach Neuladen steht die Position noch im Verlauf)
  let { trail, pos } = readTrail();
  const here = appPath(null);
  const idx = (window.history.state as TaggedState | null)?.__tc;
  if (typeof idx === "number" && idx >= 0 && idx < trail.length) {
    pos = idx;
    trail[pos] = here;
    beginReturn(pos); // neu geladen oder von einer fremden Seite zurück
  } else {
    trail = [...trail.slice(0, pos + 1), here];
    pos = trail.length - 1;
    native.replace.call(window.history, withIndex(window.history.state, pos), "", window.location.href);
  }
  writeTrail(trail, pos);

  // Der eigene Scrollbereich meldet sein Scrollen nicht ans Fenster, deshalb in der Fangphase mithören.
  document.addEventListener("scroll", (e) => {
    if (e.target === document || (e.target as Element).id === "app-scroll") rememberScroll(readTrail().pos);
  }, { capture: true, passive: true });
  window.addEventListener("pagehide", storeScroll);

  window.history.pushState = function (data, unused, url) {
    cancelReturn();
    const t = readTrail();
    const next = [...t.trail.slice(0, t.pos + 1), appPath(url)];
    writeTrail(next, next.length - 1);
    return native.push.call(window.history, withIndex(data, next.length - 1), unused, url);
  };
  window.history.replaceState = function (data, unused, url) {
    const t = readTrail();
    const p = Math.max(0, t.pos);
    const next = [...t.trail];
    next[p] = appPath(url);
    writeTrail(next, p);
    return native.replace.call(window.history, withIndex(data, p), unused, url);
  };

  window.addEventListener("popstate", (e) => {
    const i = (e.state as TaggedState | null)?.__tc;
    const t = readTrail();
    if (typeof i === "number" && i >= 0 && i < t.trail.length) {
      const next = [...t.trail];
      next[i] = appPath(null);
      writeTrail(next, i);
      beginReturn(i);
      // Nur der Anker hat sich geändert: Es kommt keine neue Seite, auf die gewartet werden müsste.
      if (addressKey() === shown) restoreScroll(i);
    } else cancelReturn();
  });
}

/**
 * Führt die Spur der besuchten Seiten passend zum Browser-Verlauf mit (für Zurück).
 * Jeder Verlaufseintrag bekommt seine Position in der Spur; so stimmt die Spur auch nach
 * Zurück-Gesten des Browsers, Sprüngen im Verlauf und Neuladen der Seite.
 */
export function NavTracker({ viewer }: { viewer: string }) {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const before = useRef<string | null>(null);
  useEffect(install, []);
  // Anderes Konto oder andere Rolle: Herzen und Feed des vorigen vergessen.
  useEffect(() => () => {
    clearLikes();
    clearFeed();
  }, [viewer]);
  // Neue Seite ist da: nach Zurück an die alte Stelle, sonst nach oben. Reiter und Filter derselben Seite bleiben stehen.
  useEffect(() => {
    shown = pageKey(pathname, query);
    const { pos } = readTrail();
    const changed = before.current !== null && before.current !== pathname;
    before.current = pathname;
    if (isReturning()) restoreScroll(pos);
    else if (changed && !window.location.hash) startAtTop(pos);
  }, [pathname, query]);
  return null;
}
