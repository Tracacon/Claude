/** Kummerkasten: gemeinsame Werte und kleine Helfer (ohne Datenbankzugriff, gut testbar). */

export const FEEDBACK_KINDS = ["idea", "bug", "other"] as const;
export const FEEDBACK_STATUSES = ["new", "seen", "done"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

/**
 * Die Seite, von der aus jemand den Kummerkasten geöffnet hat. Nur App-interne Pfade
 * (beginnen mit einem einzelnen "/"), ohne Sprachkürzel, höchstens 300 Zeichen.
 */
export function cleanFeedbackPage(raw: string | null | undefined): string | null {
  const page = (raw ?? "").trim();
  if (!page.startsWith("/") || page.startsWith("//")) return null;
  const path = page.replace(/^\/(de|en)(?=\/|$)/, "") || "/";
  if (path.startsWith("/kummerkasten")) return null;
  return path.slice(0, 300);
}

/** Kurze, verständliche Gerätebeschreibung aus der Browserkennung, z. B. "iPhone · Safari". */
export function describeDevice(userAgent: string | null | undefined): string | null {
  const ua = userAgent ?? "";
  if (!ua) return null;
  const device =
    /iPad/.test(ua) ? "iPad"
    : /iPhone/.test(ua) ? "iPhone"
    : /Android/.test(ua) ? "Android"
    : /Macintosh|Mac OS X/.test(ua) ? "Mac"
    : /Windows/.test(ua) ? "Windows"
    : /Linux/.test(ua) ? "Linux"
    : "Gerät unbekannt";
  const browser =
    /EdgA?\//.test(ua) ? "Edge"
    : /SamsungBrowser\//.test(ua) ? "Samsung Internet"
    : /OPR\//.test(ua) ? "Opera"
    : /Firefox\/|FxiOS\//.test(ua) ? "Firefox"
    : /Chrome\/|CriOS\//.test(ua) ? "Chrome"
    : /Safari\//.test(ua) ? "Safari"
    : "Browser unbekannt";
  return `${device} · ${browser}`;
}
