"use client";

import { useMemo, useSyncExternalStore } from "react";
import { DRAW_STORAGE_KEY, parseSetup, type DrawSetup } from "@/lib/number-draw";

const CHANGED = "tracacon-zufallsgenerator";

function read(): string | null {
  try { return localStorage.getItem(DRAW_STORAGE_KEY); } catch { return null; }
}
/** "storage" meldet Änderungen aus anderen Fenstern (Steuerung → Beamer), das eigene Ereignis die im selben Fenster. */
function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(CHANGED, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(CHANGED, notify);
  };
}

/** null, solange der Browser noch nicht gelesen hat */
export function useDrawSetup(): DrawSetup | null {
  const raw = useSyncExternalStore(subscribe, read, () => undefined);
  return useMemo(() => (raw === undefined ? null : parseSetup(raw)), [raw]);
}

/** Ändert immer den zuletzt gespeicherten Stand, auch wenn die Steuerung in zwei Fenstern offen ist. */
export function updateDrawSetup(change: (current: DrawSetup) => DrawSetup): boolean {
  try {
    localStorage.setItem(DRAW_STORAGE_KEY, JSON.stringify(change(parseSetup(localStorage.getItem(DRAW_STORAGE_KEY)))));
    window.dispatchEvent(new Event(CHANGED));
    return true;
  } catch {
    return false;
  }
}
