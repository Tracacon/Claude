import { describe, expect, it } from "vitest";
import { matchWinner, readWinnerStatus, winnerPollStart } from "@/lib/event-pass/winner-signal";

describe("Gewinnsignal im eigenen Messepass", () => {
  const window = { startsAt: "2027-01-03T13:00:00+01:00", endsAt: "2027-01-03T13:20:00+01:00" };
  const time = (value: string) => Date.parse(`2027-01-03T${value}+01:00`);
  it("vergleicht die vollständige Losnummer inklusive Rundenpräfix", () => {
    const draw = { id: "test-draw", prize: "Test-Booster", number: "A-0042" };
    expect(matchWinner("A-0042", { draw })).toEqual(draw);
    expect(matchWinner("L-0042", { draw })).toBeNull();
    expect(matchWinner("A-0041", { draw })).toBeNull();
    expect(matchWinner("A-0042", { draw: null })).toBeNull();
    expect(matchWinner("A-0042", { draw: { ...draw, id: "" } })).toBeNull();
    expect(matchWinner("A-0042", { draw: { ...draw, prize: {} } })).toBeNull();
  });
  it("unterscheidet bestätigte Abholung/Neuziehung von unvollständiger Antwort", () => {
    const draw = { id: "test-draw", prize: "Test-Booster", number: "A-0042" };
    expect(readWinnerStatus("A-0042", { draw })).toEqual(draw);
    expect(readWinnerStatus("A-0042", { draw: null })).toBeNull();
    expect(readWinnerStatus("A-0042", { draw: { ...draw, number: "A-0043" } })).toBeNull();
    for (const invalid of [null, {}, { draw: undefined }, { draw: {} }, { draw: { ...draw, id: "" } }, { draw: { ...draw, number: "unbekannt" } }, { draw: { ...draw, prize: 1 } }]) {
      expect(readWinnerStatus("A-0042", invalid)).toBeUndefined();
    }
  });
  it("prüft live nur rund um die eigene Ziehung, im Test auch bei spontanem Start", () => {
    expect(winnerPollStart(window, false, time("10:30:00"))).toBe(60 * 60 * 1000);
    expect(winnerPollStart(window, false, time("12:59:30"))).toBe(10_000);
    expect(winnerPollStart(window, false, time("13:05:00"))).toBe(0);
    expect(winnerPollStart(window, false, time("13:21:00"))).toBeNull();
    expect(winnerPollStart(window, true, time("12:30:00"))).toBe(0);
  });
});
