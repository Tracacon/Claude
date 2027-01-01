import type { KasseHall } from "@/lib/kasse";

/** Ab diesem Anteil der Höchstzahl warnt der Zähler */
export const HALL_WARN = 0.9;
/**
 * So lange gilt ein nachgetragener Scannerstand als frisch. Danach ist die Belegung unsicher:
 * Bei 800 Personen in 30 Minuten fehlen nach 15 Minuten schnell 400 Scans.
 */
export const HALL_SCAN_FRESH_MINUTES = 10;

export type HallLevel = "none" | "ok" | "warn" | "full";
export type HallStatus = { level: HallLevel; share: number; age: number | null; sure: boolean; offline: boolean };
/** Ohne erfolgreiche Antwort seit so vielen Sekunden gilt das Gerät als ohne Verbindung (Abfrage alle 3 Sekunden) */
export const HALL_OFFLINE_SECONDS = 15;
/** Wie lange die letzte erfolgreiche Antwort her ist: auf diesem Gerät gemessen, unabhängig von seiner Uhrzeit */
export type HallClock = { sinceMs: number };

/** Minuten seit dem letzten Scannerstand, gemessen an der Serveruhr der Antwort */
export function hallScanAge(hall: Pick<KasseHall, "scannedAt" | "serverNow">, sinceMs = 0): number | null {
  if (!hall.scannedAt) return null;
  // Serveruhr der letzten Antwort plus die Zeit seitdem: So altert der Stand auch, wenn keine Antwort mehr kommt.
  const now = (hall.serverNow ? Date.parse(hall.serverNow) : Date.now()) + sinceMs;
  return Math.max(0, Math.floor((now - Date.parse(hall.scannedAt)) / 60000));
}

/**
 * Wie voll und wie sicher. sure = frischer Scannerstand vorhanden. Ohne ihn zeigt die Übersicht nie „alles grün“,
 * weil noch nicht erfasste Vorverkaufs-Tickets fehlen können.
 */
export function hallStatus(hall: KasseHall, clock: HallClock = { sinceMs: 0 }): HallStatus {
  const age = hallScanAge(hall, clock.sinceMs);
  const offline = clock.sinceMs >= HALL_OFFLINE_SECONDS * 1000;
  const sure = !offline && hall.scanned != null && age !== null && age < HALL_SCAN_FRESH_MINUTES;
  const share = hall.capacity ? hall.inside / hall.capacity : 0;
  const level: HallLevel = !hall.capacity ? "none" : share >= 1 ? "full" : share >= HALL_WARN ? "warn" : "ok";
  return { level, share, age, sure, offline };
}

/** Check complete server responses, not a local estimate. Legacy or inconsistent RPC replies must not confirm a scan. */
export function confirmedHallScan(hall: KasseHall, scanned: number): boolean {
  return hall.scanned === scanned && !!hall.scannedAt &&
    [hall.band, hall.out, hall.correction].every(Number.isInteger) &&
    hall.inside === Math.max(0, scanned + hall.band! + (hall.paidWait ?? 0) - hall.out! + hall.correction!);
}

/** A read started before an action or a more recent read can never replace the new stand. */
export class HallReadOrder {
  private epoch = 0;
  private read = 0;
  action() { this.epoch++; }
  begin() { return { epoch: this.epoch, read: ++this.read }; }
  accepts(token: { epoch: number; read: number }) {
    return token.epoch === this.epoch && token.read === this.read;
  }
}
