import { describe, expect, it } from "vitest";
import { activeDraw, drawNumber, EMPTY_SETUP, finishDraw, openNumbers, parseSetup, prizeLeft, randomIndex, validPrize, validRange, type DrawSetup } from "@/lib/number-draw";

const setup = (over: Partial<DrawSetup> = {}): DrawSetup => ({ from: 1, to: 5, prizes: [{ id: "a", name: "Display", count: 2 }], draws: [], ...over });

describe("Zufallsgenerator", () => {
  it("prüft Nummernbereich und Gewinne", () => {
    expect(validRange(1, 300)).toBe(true);
    expect(validRange(7, 7)).toBe(true);
    for (const [a, b] of [[5, 4], [0, 4], [1, 100_000], [1.5, 4], [NaN, 4]]) expect(validRange(a, b)).toBe(false);
    expect(validPrize("Booster", 3)).toBe(true);
    expect(validPrize("  ", 3)).toBe(false);
    expect(validPrize("Booster", 0)).toBe(false);
  });

  it("zieht jede Nummer höchstens einmal, auch nach „Nicht da“", () => {
    let s = setup({ prizes: [{ id: "a", name: "Display", count: 5 }] });
    for (let i = 0; i < 5; i++) {
      s = drawNumber(s, "a", `d${i}`);
      s = finishDraw(s, `d${i}`, i % 2 ? "absent" : "claimed");
    }
    expect(s.draws.map((d) => d.number).sort()).toEqual([1, 2, 3, 4, 5]);
    expect(openNumbers(s)).toEqual([]);
    expect(drawNumber(s, "a", "x")).toBe(s);
  });

  it("vergibt nicht mehr Gewinne als festgelegt und ruft immer nur eine Nummer auf", () => {
    let s = drawNumber(setup(), "a", "d1");
    expect(drawNumber(s, "a", "d2")).toBe(s);
    s = finishDraw(s, "d1", "absent");
    expect(prizeLeft(s, s.prizes[0])).toBe(2);
    s = finishDraw(drawNumber(s, "a", "d2"), "d2", "claimed");
    s = finishDraw(drawNumber(s, "a", "d3"), "d3", "claimed");
    expect(prizeLeft(s, s.prizes[0])).toBe(0);
    expect(drawNumber(s, "a", "d4")).toBe(s);
    expect(activeDraw(s)).toBeNull();
    expect(finishDraw(s, "d2", "absent")).toEqual(s);
  });

  it("bevorzugt keine Nummer: unpassende Zufallswerte werden verworfen", () => {
    const values = [2 ** 32 - 1, 7];
    expect(randomIndex(3, () => values.shift()!)).toBe(1);
    const hits = [0, 0, 0, 0, 0];
    for (let i = 0; i < 20_000; i++) hits[randomIndex(5)]++;
    for (const h of hits) expect(Math.abs(h - 4000)).toBeLessThan(400);
  });

  it("liest den gespeicherten Stand und verwirft Unbrauchbares", () => {
    const s = drawNumber(setup(), "a", "d1");
    expect(parseSetup(JSON.stringify(s))).toEqual(s);
    expect(parseSetup(null)).toEqual(EMPTY_SETUP);
    for (const raw of ["kaputt", "null", "[]", '{"from":9,"to":1,"prizes":[{"id":1}],"draws":[{}]}']) expect(parseSetup(raw)).toEqual(EMPTY_SETUP);
  });
});
