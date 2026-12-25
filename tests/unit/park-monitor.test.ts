import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parkClock, parkConfirmed, parkCountdown, parkNumbers, parkScene, parkSeconds, parkSounds, parkTimesValid, type ParkGate, type ParkTimes } from "@/lib/park-monitor";

const times: ParkTimes = { early: "10:00", regular: "11:00", late: "14:00", ends: "17:00" };
const free: ParkGate = { hold: false, closed: false };
const at = (t: string, plus = 0, gate = free, x: ParkTimes | null = times) => parkScene(x, parkSeconds(t) + plus, gate);

describe("Freizeitpark-Monitor", () => {
  it("läuft durch den Tag", () => {
    expect(at("09:00")).toMatchObject({ kind: "before", phase: null, left: 3600, next: { key: "early" }, day: 0 });
    expect(at("10:00", -10)).toMatchObject({ kind: "countdown", left: 10 });
    expect(at("10:00")).toMatchObject({ kind: "open", phase: "early", since: 0, next: { key: "regular" } });
    expect(at("11:00", -1)).toMatchObject({ kind: "countdown", phase: "early", left: 1 });
    expect(at("11:00")).toMatchObject({ kind: "open", phase: "regular" });
    expect(at("14:00")).toMatchObject({ kind: "open", phase: "late", next: null, left: 0 });
    expect(at("17:00")).toMatchObject({ kind: "over", day: 1 });
  });
  it("geht ohne Early und Late Access", () => {
    const only = { ...times, early: null, late: null };
    expect(at("10:30", 0, free, only)).toMatchObject({ kind: "before", next: { key: "regular" } });
    expect(at("15:00", 0, free, only)).toMatchObject({ kind: "open", phase: "regular", next: null });
  });
  it("Sperren vom Team gehen vor, auch im Countdown", () => {
    const hold = { ...free, hold: true };
    expect(at("12:00", 0, hold).kind).toBe("pause");
    expect(at("11:00", -5, hold).kind).toBe("pause");
    expect(at("10:00", -5, hold).kind).toBe("pause");
    expect(at("09:00", 0, hold).kind).toBe("pause");
    expect(parkScene(times, 43200, hold, -1).kind).toBe("pause");
    expect(at("12:00", 0, { ...hold, closed: true }).kind).toBe("closed");
    expect(at("17:00", 0, hold).kind).toBe("pause");
    expect(at("17:00", 0, { ...free, closed: true }).kind).toBe("over");
  });
  it("kennt Tage vor und nach dem Event und fehlende Zeiten", () => {
    expect(parkScene(times, 43200, free, -1)).toMatchObject({ kind: "soon" });
    expect(parkScene(times, 43200, free, 1).kind).toBe("over");
    expect(parkScene(null, 43200, free).kind).toBe("unset");
  });
  it("folgt ohne Einlasszeiten allein dem Team", () => {
    expect(parkScene(null, 43200, { ...free, live: true })).toMatchObject({ kind: "open", phase: null });
    expect(parkScene(null, 43200, { ...free, live: true, hold: true }).kind).toBe("pause");
    expect(parkScene(null, 43200, { ...free, live: true, closed: true }).kind).toBe("closed");
  });
  it("zeigt Wartenummern, auch wenn das Team schon vor der Öffnung aufruft", () => {
    const state = { serverNow: "", stopUntil: null, initialSeconds: 0, adjustmentMinutes: 0, revision: 1, hasQueue: true, calledThrough: 0, lastCallFrom: 0 };
    expect(parkNumbers(null)).toBeNull();
    expect(parkNumbers({ ...state, hasQueue: false, calledThrough: 9 })).toBeNull();
    expect(parkNumbers({ ...state, closed: true })).toBeNull();
    expect(parkNumbers(state)).toBe("wait");
    expect(parkNumbers({ ...state, calledThrough: 5 })).toBe("call");
    expect(at("09:55", 0, { ...free, numbers: "wait" }).kind).toBe("before");
    expect(at("09:55", 0, { ...free, numbers: "call" })).toMatchObject({ kind: "open", phase: null, next: { key: "early" } });
  });
  it("kündigt ohne bestätigten Teamstand keine Öffnung an", () => {
    const kind = (t: string, plus: number, offline: boolean, lost = false) => parkConfirmed(at(t, plus), offline, lost).kind;
    expect(kind("11:00", -5, true)).toBe("check");
    expect(kind("11:00", 0, true)).toBe("check");
    expect(kind("11:00", 44, true)).toBe("check");
    expect(kind("11:30", 0, true)).toBe("open");
    expect(kind("11:30", 0, true, true)).toBe("check");
    expect(kind("11:00", -5, false)).toBe("countdown");
    expect(kind("17:00", 0, true, true)).toBe("over");
    // keine Öffnungstöne in der Unterbrechung, nach der Rückkehr gilt sofort die Sperre
    const check = parkConfirmed(at("11:00"), true, false);
    expect(parkSounds(at("11:00", -11), check)).toEqual([]);
    expect(parkSounds(check, at("11:00", 3))).toEqual([]);
    expect(parkSounds(check, at("11:00", 3, { ...free, hold: true }))).toEqual(["pause"]);
  });
  it("rechnet in der Ortszeit des Events, im Winter und im Sommer", () => {
    expect(parkClock(Date.parse("2027-01-03T09:00:00Z"), "Europe/Berlin")).toEqual({ date: "2027-01-03", seconds: 36000 });
    expect(parkClock(Date.parse("2027-07-03T22:30:05Z"), "Europe/Berlin")).toEqual({ date: "2027-07-04", seconds: 1805 });
  });
  it("prüft die Reihenfolge", () => {
    expect(parkTimesValid(times)).toBe(true);
    expect(parkTimesValid({ ...times, late: null, early: null })).toBe(true);
    expect(parkTimesValid({ ...times, late: "11:00" })).toBe(false);
    expect(parkTimesValid({ ...times, regular: "" })).toBe(false);
  });
  it("sagt nur beim Wechsel an, und jede Tondatei gibt es", () => {
    const early = at("10:59", 55), regular = at("11:00"), pause = at("12:00", 0, { ...free, hold: true });
    expect(parkSounds(null, regular)).toEqual([]);
    expect(parkSounds(regular, at("11:00", 1))).toEqual([]);
    expect(parkSounds(early, regular)).toEqual(["fanfare", "regular"]);
    expect(parkSounds(at("11:30"), pause)).toEqual(["pause"]);
    expect(parkSounds(pause, at("12:01"))).toEqual(["fanfare"]);
    expect(parkSounds(at("09:00"), at("09:01", 0, { ...free, hold: true }))).toEqual([]);
    expect(parkSounds(at("16:59"), at("17:00"))).toEqual(["fanfare", "ende"]);
    for (const f of ["fanfare", "early", "regular", "late", "pause", "ende", "musik"]) {
      expect(existsSync(join(__dirname, `../../public/park/${f}.mp3`)), f).toBe(true);
    }
  });
  it("schreibt die Restzeit", () => {
    expect(parkCountdown(65)).toBe("01:05");
    expect(parkCountdown(3 * 3600)).toBe("3:00:00");
  });
});
