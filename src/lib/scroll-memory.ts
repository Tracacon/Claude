/**
 * Beim Zurückgehen wieder an dieselbe Stelle. Am Handy scrollt ein eigener Bereich (#app-scroll in globals.css)
 * statt des Fensters; dessen Position merkt sich weder der Browser noch Next.js. Deshalb merkt sie sich die App
 * zu jedem Verlaufseintrag (Position in der Spur, siehe nav-tracker.tsx).
 */
const KEY = "tc-scroll";
const PHONE = "(max-width: 639.98px)"; // wie in globals.css
const GIVE_UP_MS = 4000; // so lange darf die Seite nachladen
const HOLD_MS = 400; // danach noch kurz halten, falls Bilder den Inhalt verschieben

let saved: number[] | null = null;
/** Ziel, solange ein Zurück oder Vor noch nicht fertig ist */
let returning: number | null = null;
let stopRestore: (() => void) | null = null;

export function pageScroller(): HTMLElement | null {
  const own = window.matchMedia(PHONE).matches ? document.getElementById("app-scroll") : null;
  return own ?? (document.scrollingElement as HTMLElement | null);
}

function positions(): number[] {
  if (saved) return saved;
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
    saved = Array.isArray(raw) ? raw.map((n) => (typeof n === "number" && n > 0 ? n : 0)) : [];
  } catch {
    saved = [];
  }
  return saved;
}

/** Erst beim Verlassen schreiben, nicht bei jedem Scrollschritt. */
export function storeScroll() {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(Array.from(positions(), (n) => Math.round(n ?? 0))));
  } catch {
    // ohne Speicher bleibt es bis zum Neuladen gemerkt
  }
}

export function rememberScroll(pos: number) {
  const el = pageScroller();
  // Während des Zurückgehens gehört die Position noch zur alten Seite.
  if (el && pos >= 0 && returning === null) positions()[pos] = el.scrollTop;
}

/** Läuft gerade ein Zurück oder Vor im Verlauf? */
export const isReturning = () => returning !== null;

/** Zurück oder Vor beginnt: Ziel festhalten, bevor sich die Seite ändert. */
export function beginReturn(pos: number) {
  stopRestore?.();
  returning = positions()[pos] ?? 0;
}

export function cancelReturn() {
  stopRestore?.();
  returning = null;
}

/** Die Zielseite ist da: zur gemerkten Stelle, sobald genug Inhalt geladen ist. Tippen oder Scrollen hat Vorrang. */
export function restoreScroll(pos: number) {
  const target = returning;
  if (target === null) return;
  stopRestore?.();
  const began = performance.now();
  let reached: number | null = null;
  let frame = 0;
  const events = ["touchstart", "wheel", "keydown", "pointerdown"] as const;
  const stop = () => {
    cancelAnimationFrame(frame);
    events.forEach((name) => window.removeEventListener(name, stop, true));
    stopRestore = null;
    returning = null;
    rememberScroll(pos);
  };
  const step = (now: number) => {
    const el = pageScroller();
    if (!el) return stop();
    if (Math.abs(el.scrollTop - target) > 1) el.scrollTop = target;
    if (reached === null && Math.abs(el.scrollTop - target) <= 1) reached = now;
    if (now - began > GIVE_UP_MS || (reached !== null && now - reached > HOLD_MS)) return stop();
    frame = requestAnimationFrame(step);
  };
  stopRestore = stop;
  events.forEach((name) => window.addEventListener(name, stop, { capture: true, passive: true }));
  step(began);
}

/** Neue Seite: immer ganz oben beginnen. */
export function startAtTop(pos: number) {
  const el = pageScroller();
  if (el) el.scrollTop = 0;
  if (pos >= 0) positions()[pos] = 0;
}
