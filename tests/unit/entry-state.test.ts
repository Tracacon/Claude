import { describe, expect, it } from "vitest";
import { entryTime, printTime, type EntryState } from "../../src/lib/entry-state";

const start = Date.parse("2027-01-03T11:00:00Z");
const base: EntryState = {
  serverNow: new Date(start).toISOString(), stopUntil: new Date(start + 3600000).toISOString(), initialSeconds: 3600,
  adjustmentMinutes: 0, revision: 1, hasQueue: true, calledThrough: 0, lastCallFrom: 0,
};

describe("Einlass-Countdown", () => {
  it("beginnt rot, läuft über orange und wechselt exakt bei null", () => {
    expect(entryTime(base, start)).toMatchObject({ seconds: 3600, stopped: true, hue: 7 });
    expect(entryTime(base, start + 1800000)).toMatchObject({ progress: .5, hue: 36 });
    expect(entryTime(base, start + 3599999)).toMatchObject({ seconds: 1, stopped: true });
    expect(entryTime(base, start + 3600000)).toMatchObject({ seconds: 0, stopped: false, hue: 141 });
  });

  it("springt bei 55 → 35 Minuten zur entsprechenden Farbe der ursprünglichen Stunde", () => {
    const earlier = { ...base, stopUntil: new Date(start + 40 * 60000).toISOString() };
    const t = entryTime(earlier, start + 5 * 60000);
    expect(printTime(t.seconds)).toBe("35:00");
    expect(t.hue).toBe(entryTime(base, start + 25 * 60000).hue);
    const later = { ...base, stopUntil: new Date(start + 80 * 60000).toISOString() };
    expect(entryTime(later, start).hue).toBe(7);
  });
});
