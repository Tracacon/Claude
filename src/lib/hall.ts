import type { KasseHall } from "@/lib/kasse";

/** Ab diesem Anteil der Höchstzahl warnt der Zähler */
export const HALL_WARN = 0.9;
/**
 * So lange gilt ein nachgetragener Scannerstand als frisch. Danach ist die Belegung unsicher:
 * Bei 800 Personen in 30 Minuten fehlen nach 15 Minuten schnell 400 Scans.
 */
export const HALL_SCAN_FRESH_MINUTES = 10;

export type HallLevel = "none" | "ok" | "warn" | "full";
export type HallStatus = { level: HallLevel; share: number; age: number | null; sure: boolean };

/** Minuten seit dem letzten Scannerstand, gemessen an der Serveruhr der Antwort */
export function hallScanAge(hall: Pick<KasseHall, "scannedAt" | "serverNow">): number | null {
  if (!hall.scannedAt) return null;
  const now = hall.serverNow ? Date.parse(hall.serverNow) : Date.now();
  return Math.max(0, Math.floor((now - Date.parse(hall.scannedAt)) / 60000));
}

/**
 * Wie voll und wie sicher. sure = frischer Scannerstand vorhanden. Ohne ihn zeigt die Übersicht nie „alles grün“,
 * weil noch nicht erfasste Vorverkaufs-Tickets fehlen können.
 */
export function hallStatus(hall: KasseHall): HallStatus {
  const age = hallScanAge(hall);
  const sure = hall.scanned != null && age !== null && age < HALL_SCAN_FRESH_MINUTES;
  const share = hall.capacity ? hall.inside / hall.capacity : 0;
  const level: HallLevel = !hall.capacity ? "none" : share >= 1 ? "full" : share >= HALL_WARN ? "warn" : "ok";
  return { level, share, age, sure };
}
