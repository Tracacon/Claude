/**
 * Wischen zwischen Bereichen (Hauptmenü unten und Reiter im Profil).
 * Reine Rechenregeln, damit sie ohne Browser getestet werden können.
 */

/** Mindestweg in Bildpunkten, ab dem ein Wischen zählt */
export const SWIPE_MIN = 60;
/** Waagrecht muss deutlich überwiegen (sonst ist es Scrollen) */
export const SWIPE_RATIO = 1.8;
/** Schnelles Wischen: in dieser Zeit (ms) reicht der Mindestweg */
export const SWIPE_FAST_MS = 600;
/** Langsames Ziehen zählt, wenn der Finger so viel der Breite zurücklegt */
export const SWIPE_SLOW_SHARE = 0.35;
/** Rand, an dem das Handy selbst „zurück“ macht (iPhone): dort nicht eingreifen */
export const EDGE = 24;

/**
 * Richtung eines Wischens: "next" (nach links gewischt → rechter Nachbar), "prev" oder null.
 */
export function swipeDirection(dx: number, dy: number, ms: number, width: number): "next" | "prev" | null {
  const ax = Math.abs(dx);
  if (ax < SWIPE_MIN || ax < Math.abs(dy) * SWIPE_RATIO) return null;
  if (ms > SWIPE_FAST_MS && ax < width * SWIPE_SLOW_SHARE) return null;
  return dx < 0 ? "next" : "prev";
}

/** Nachbar in einer Reihe von Zielen, oder null am Ende */
export function neighbor<T>(items: readonly T[], current: number, dir: "next" | "prev" | null): T | null {
  if (dir === null || current < 0) return null;
  const i = dir === "next" ? current + 1 : current - 1;
  return i >= 0 && i < items.length ? items[i] : null;
}

/** Index des aktuellen Hauptbereichs (nur genau diese Seiten, keine Unterseiten) */
export function mainIndex(pathname: string, hrefs: readonly string[]): number {
  const path = pathname.length > 1 ? pathname.replace(/\/$/, "") : pathname;
  return hrefs.indexOf(path);
}
