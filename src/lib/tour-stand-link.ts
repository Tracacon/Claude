import { FLOOR_STAND_ORDER, standPath } from "@/lib/event-floor-plan";

export type ResolvedPublicStand = {
  /** Fortlaufende öffentliche Standnummer (1..N), wie sie auf Schildern steht. */
  publicStand: number;
  /** Feste interne Standnummer für Hallenplan-Links und Datenabgleich. */
  internalStand: number;
};

/**
 * Prüft eine öffentliche Standnummer aus Query-Parametern.
 * Unbekannte oder ungültige Werte liefern null, damit der normale Rundgang-Einstieg greift.
 */
export function parsePublicStand(raw: unknown): ResolvedPublicStand | null {
  const value = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim() : "";
  if (!/^[1-9]\d{0,2}$/.test(value)) return null;
  const publicStand = Number(value);
  if (!Number.isInteger(publicStand) || publicStand < 1 || publicStand > FLOOR_STAND_ORDER.length) return null;
  return { publicStand, internalStand: FLOOR_STAND_ORDER[publicStand - 1] };
}

/** App-Link in den 3D-Rundgang, optional direkt mit öffentlicher Standnummer. */
export function tourHref(eventId: string, publicStand?: number | null): string {
  const resolved = parsePublicStand(publicStand);
  return resolved ? `/termine/${eventId}/rundgang?stand=${resolved.publicStand}` : `/termine/${eventId}/rundgang`;
}

/** Rücksprung aus dem 3D-Rundgang zum 2D-Hallenplan, bei gewähltem Stand direkt zu dessen Karte. */
export function tourBackHref(eventId: string, internalStand?: number | null): string {
  if (typeof internalStand === "number" && FLOOR_STAND_ORDER.includes(internalStand)) {
    return standPath(eventId, internalStand);
  }
  return `/termine/${eventId}#hallenplan`;
}

/** Iframe-Adresse für den DAS-K-Rundgang mit validierter öffentlicher Standnummer. „world“ zeigt nach der Figur die Map-Auswahl. */
export function tourIframeSrc(eventId: string, locale: string, publicStand?: number | null, world = false): string {
  const resolved = parsePublicStand(publicStand);
  const base = `/rundgang-das-k/index.html?termin=${encodeURIComponent(eventId)}&sprache=${encodeURIComponent(locale)}`;
  return resolved ? `${base}&stand=${resolved.publicStand}` : world ? `${base}&welt=1` : base;
}
