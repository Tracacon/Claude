import { describe, expect, it } from "vitest";
import { entryProgress, entryTime, printTime, rollEntrySeconds, type EntryState } from "../../src/lib/entry-state";

const start = Date.parse("2027-01-03T11:00:00Z");
const base: EntryState = {
  serverNow: new Date(start).toISOString(), stopUntil: new Date(start + 3600000).toISOString(), initialSeconds: 3600,
  adjustmentMinutes: 0, revision: 1, hasQueue: true, calledThrough: 0, lastCallFrom: 0,
};

describe("Einlass-Countdown", () => {
  it("beginnt rot, läuft über orange und wechselt exakt bei null", () => {
    expect(entryTime(base, start)).toMatchObject({ seconds: 3600, stopped: true, hue: 0 });
    expect(entryTime(base, start + 1800000)).toMatchObject({ progress: .5, hue: 24 });
    expect(entryTime(base, start + 3599999)).toMatchObject({ seconds: 1, stopped: true });
    expect(entryProgress(2280, 3600).hue).toBeLessThan(35); // 38 Min. verbleiben
    expect(entryProgress(1, 3600).hue).toBeLessThan(48);
    expect(entryTime(base, start + 3600000)).toMatchObject({ seconds: 0, stopped: false, hue: 141 });
  });

  it("springt bei 55 → 35 Minuten zur entsprechenden Farbe der ursprünglichen Stunde", () => {
    const earlier = { ...base, stopUntil: new Date(start + 40 * 60000).toISOString() };
    const t = entryTime(earlier, start + 5 * 60000);
    expect(printTime(t.seconds)).toBe("35:00");
    expect(t.hue).toBe(entryTime(base, start + 25 * 60000).hue);
    const later = { ...base, stopUntil: new Date(start + 80 * 60000).toISOString() };
    expect(entryTime(later, start).hue).toBe(0);
  });
});


describe("Animierte Zeitkorrektur", () => {
  it.each([[3300, 2100], [1080, 2280]])("rollt von %d auf %d mit Rampe", (from, to) => {
    const samples = [0, .1, .4, .5, .6, .9, 1].map(p => rollEntrySeconds(from, to, p));
    expect(samples[0]).toBe(from);
    expect(samples[3]).toBe((from + to) / 2);
    expect(samples[6]).toBe(to);
    expect(Math.abs(samples[1] - samples[0])).toBeLessThan(Math.abs(samples[3] - samples[2]));
    expect(Math.abs(samples[6] - samples[5])).toBeLessThan(Math.abs(samples[4] - samples[3]));
  });
});

it("gibt einen unbefristeten Stopp auch bei verstellter Geräteuhr nie frei", () => {
  for (const state of [{ ...base, capacityHold: true }, { ...base, stopUntil: "infinity" }]) {
    expect(entryTime(state, start + 86400000)).toMatchObject({ stopped: true, manual: true, hue: 0 });
  }
});
