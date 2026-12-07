/**
 * Wischen zwischen Bereichen (Hauptmenü unten und Reiter im Profil).
 * Reine Rechenregeln, damit sie ohne Browser getestet werden können.
 */

/** Rand, an dem das Handy selbst „zurück“ macht (iPhone): dort nicht eingreifen */
export const EDGE = 16;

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

/** Ab diesem Anteil der Breite wechselt der Bereich beim Loslassen */
export const COMMIT_SHARE = 0.22;
/** … oder bei schnellem Wischen (Bildpunkte pro Millisekunde) über einen kurzen Weg */
export const COMMIT_SPEED = 0.35;
export const COMMIT_MIN = 30;

/**
 * Beim Loslassen: wechseln oder zurückfedern? dx = Weg seit dem Aufsetzen, v = letzte Geschwindigkeit.
 * Wie bei Instagram: weit genug gezogen ODER schnell in diese Richtung geschnippt.
 */
export function swipeCommit(dx: number, v: number, width: number): "next" | "prev" | null {
  const dir = dx < 0 ? "next" : "prev";
  const far = Math.abs(dx) >= width * COMMIT_SHARE;
  const flick = Math.abs(dx) >= COMMIT_MIN && Math.abs(v) >= COMMIT_SPEED && Math.sign(v) === Math.sign(dx);
  // Schnell zurückgeschnippt: nicht wechseln
  if (far && Math.abs(v) >= COMMIT_SPEED && Math.sign(v) !== Math.sign(dx)) return null;
  return far || flick ? dir : null;
}
