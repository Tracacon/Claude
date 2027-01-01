import { describe, expect, it } from "vitest";
import { confirmedHallScan, HallReadOrder, hallScanAge, hallStatus } from "@/lib/hall";
import type { KasseHall } from "@/lib/kasse";

const now = "2027-01-03T10:30:00Z";
const hall = (over: Partial<KasseHall>): KasseHall => ({ inside: 100, capacity: 900, at: null, serverNow: now, ...over });

describe("hallStatus", () => {
  it("gilt nur mit frischem Scannerstand als sicher", () => {
    expect(hallStatus(hall({ scanned: null }))).toMatchObject({ sure: false, age: null, level: "ok" });
    expect(hallStatus(hall({ scanned: 80, scannedAt: "2027-01-03T10:25:00Z" }))).toMatchObject({ sure: true, age: 5 });
    expect(hallStatus(hall({ scanned: 80, scannedAt: "2027-01-03T10:20:00Z" }))).toMatchObject({ sure: false, age: 10 });
  });
  it("warnt ab 90 % und meldet voll ab 100 %", () => {
    expect(hallStatus(hall({ inside: 810 })).level).toBe("warn");
    expect(hallStatus(hall({ inside: 900 })).level).toBe("full");
    expect(hallStatus(hall({ capacity: null })).level).toBe("none");
  });
  it("misst das Alter an der Serveruhr", () => {
    expect(hallScanAge({ scannedAt: "2027-01-03T10:29:59Z", serverNow: now })).toBe(0);
    expect(hallScanAge({ scannedAt: null, serverNow: now })).toBeNull();
  });
  it("lässt den Stand ohne Verbindung weiter altern und zeigt nie sicher", () => {
    const fresh = hall({ scanned: 80, scannedAt: "2027-01-03T10:29:00Z" });
    expect(hallStatus(fresh, { sinceMs: 5000 })).toMatchObject({ sure: true, offline: false, age: 1 });
    expect(hallStatus(fresh, { sinceMs: 15000 })).toMatchObject({ sure: false, offline: true });
    expect(hallStatus(fresh, { sinceMs: 9 * 60000 })).toMatchObject({ sure: false, age: 10 });
  });
});

describe("Scannerstand bestätigen und veraltete Antworten verwerfen", () => {
  it("bestätigt genau die gespeicherte Gesamtzahl inklusive aller Ein- und Ausgänge", () => {
    const saved = hall({ scanned: 500, scannedAt: now, band: 12, out: 9, correction: 0, inside: 503 });
    expect(confirmedHallScan(saved, 500)).toBe(true);
    expect(confirmedHallScan({ ...saved, paidWait: 3, inside: 506 }, 500)).toBe(true);
    expect(confirmedHallScan({ ...saved, inside: 3 }, 500)).toBe(false);
    expect(confirmedHallScan({ ...saved, scanned: 450 }, 500)).toBe(false);
    expect(confirmedHallScan(hall({ inside: 3 }), 500)).toBe(false);
    expect(confirmedHallScan({ ...saved, scanned: 0, inside: 3 }, 0)).toBe(true);
  });
  it("verwirft eine vor dem Speichern gestartete Abfrage auch nachdem die Aktion beendet ist", () => {
    const order = new HallReadOrder();
    const before = order.begin();
    order.action();
    expect(order.accepts(before)).toBe(false);
    const after = order.begin();
    expect(order.accepts(after)).toBe(true);
    const newest = order.begin();
    expect(order.accepts(after)).toBe(false);
    expect(order.accepts(newest)).toBe(true);
  });
});
