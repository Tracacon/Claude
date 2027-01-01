import { describe, expect, it } from "vitest";
import { activeDraw, countOpenTickets, drawNumber, EMPTY_SETUP, finishDraw, openTickets, overlaps, parseSetup, poolSize, prizeLeft, randomIndex, rangeUsed, redrawAbsent, selectDrawRound, validPrize, validRange, type DrawSetup } from "@/lib/number-draw";

const setup = (over: Partial<DrawSetup> = {}): DrawSetup => ({ ranges: [{ id: "r", color: "red", from: 1, to: 3 }, { id: "b", color: "blue", from: 1, to: 2 }], prizes: [{ id: "a", name: "Display", count: 2 }], draws: [], ...over });

describe("Zufallsgenerator", () => {
  it("prüft Nummernbereich und Gewinne", () => {
    expect(validRange(1, 300)).toBe(true);
    expect(validRange(7, 7)).toBe(true);
    for (const [a, b] of [[5, 4], [0, 4], [1, 100_000], [1.5, 4], [NaN, 4]]) expect(validRange(a, b)).toBe(false);
    expect(validPrize("Booster", 3)).toBe(true);
    expect(validPrize("  ", 3)).toBe(false);
    expect(validPrize("Booster", 0)).toBe(false);
  });

  it("zieht jedes Los aus allen Farben höchstens einmal, auch nach „Nicht da“", () => {
    let s = setup({ prizes: [{ id: "a", name: "Display", count: 5 }] });
    for (let i = 0; i < 5; i++) {
      s = drawNumber(s, "a", `d${i}`);
      s = finishDraw(s, `d${i}`, i % 2 ? "absent" : "claimed");
    }
    expect(s.draws.map((d) => `${d.color} ${d.number}`).sort()).toEqual(["blue 1", "blue 2", "red 1", "red 2", "red 3"]);
    expect(openTickets(s)).toEqual([]);
    expect(drawNumber(s, "a", "x")).toBe(s);
  });

  it("erkennt doppelte Lose nur innerhalb derselben Farbe", () => {
    const s = setup();
    expect(poolSize(s)).toBe(5);
    expect(overlaps(s.ranges, { color: "red", from: 3, to: 9 })).toBe(true);
    expect(overlaps(s.ranges, { color: "red", from: 4, to: 9 })).toBe(false);
    expect(overlaps(s.ranges, { color: "green", from: 1, to: 3 })).toBe(false);
    const drawn = drawNumber(s, "a", "d1", () => 4);
    expect(drawn.draws[0]).toMatchObject({ color: "blue", number: 2 });
    expect(drawn.ranges.map((r) => rangeUsed(drawn, r))).toEqual([false, true]);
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

  it("trennt explizit gewählte Runden, speichert die Farbe und erhält den gesamten Verlauf", () => {
    const initial = setup({ prizes: [{ id: "a", name: "Display", count: 5 }] });
    let s = selectDrawRound(initial, "red");
    expect(openTickets(s).map((ticket) => ticket.color)).toEqual(["red", "red", "red"]);
    expect(parseSetup(JSON.stringify(s))).toEqual(s);
    s = drawNumber(s, "a", "red1", () => 0);
    expect(selectDrawRound(s, "blue")).toBe(s);
    s = finishDraw(s, "red1", "claimed");
    const prior = s.draws;
    s = selectDrawRound(s, "blue");
    expect(s.draws).toEqual(prior);
    expect(s.ranges).toEqual(initial.ranges);
    s = drawNumber(s, "a", "blue1", () => 0);
    expect(s.draws.map(({color, number}) => `${color}:${number}`)).toEqual(["red:1", "blue:1"]);
    s = finishDraw(s, "blue1", "claimed");
    expect(selectDrawRound(s, "purple")).toBe(s);
    const all = selectDrawRound(s, null);
    expect(all.roundColor).toBeUndefined();
    expect(openTickets(all)).toEqual([{ color: "red", number: 2 }, { color: "red", number: 3 }, { color: "blue", number: 2 }]);
  });

  it("zieht bei expliziter Abwesenheit auch im Alle-Farben-Modus nur dieselbe Farbe und nie ein altes Los", () => {
    let s = drawNumber(setup({ ranges: [{ id: "r", color: "red", from: 1, to: 2 }, { id: "b", color: "blue", from: 1, to: 2 }] }), "a", "first", () => 0);
    expect(redrawAbsent(s, "wrong", "ignored", () => 0)).toBe(s);
    s = redrawAbsent(s, "first", "second", () => 0);
    expect(s.draws.map(({ color, number, status }) => `${color}:${number}:${status}`)).toEqual(["red:1:absent", "red:2:called"]);
    s = redrawAbsent(s, "second", "no-more-red", () => 0);
    expect(activeDraw(s)).toBeNull();
    expect(s.draws).toHaveLength(2);
    expect(openTickets(s)).toEqual([{ color: "blue", number: 1 }, { color: "blue", number: 2 }]);
    expect(s.roundColor).toBeUndefined();
  });

  it("wechselt bei erschöpfter ausgewählter Runde nicht still auf andere Farben", () => {
    let s = selectDrawRound(setup({ ranges: [{id: "r", color: "red", from: 1, to: 1}, {id: "b", color: "blue", from: 1, to: 1}] }), "red");
    s = drawNumber(s, "a", "d1", () => 0);
    s = redrawAbsent(s, "d1", "wrong", () => 0);
    expect(activeDraw(s)).toBeNull();
    expect(s.roundColor).toBe("red");
    expect(drawNumber(s, "a", "wrong", () => 0)).toBe(s);
    expect(parseSetup(JSON.stringify(s))).toEqual(s);
    expect(openTickets(s)).toHaveLength(0);
    expect(openTickets(s, null)).toEqual([{ color: "blue", number: 1 }]);
  });

  it("zählt offene Lose wie die eigentliche Ziehung, auch bei alten doppelt gespeicherten oder nicht mehr vorhandenen Losnummern", () => {
    const s = selectDrawRound(setup({ draws: [
      { id: "old", prizeId: "a", color: "red", number: 1, status: "absent" },
      { id: "duplicate", prizeId: "a", color: "red", number: 1, status: "claimed" },
      { id: "outside", prizeId: "a", color: "red", number: 42, status: "claimed" },
    ] }), "red");
    expect(countOpenTickets(s)).toBe(openTickets(s).length);
    expect(countOpenTickets(s, null)).toBe(openTickets(s, null).length);
    expect(countOpenTickets(s, "blue")).toBe(openTickets(s, "blue").length);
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
    for (const raw of ["kaputt", "null", "[]", '{"ranges":[{"id":"r","color":"neon","from":1,"to":3},{"id":"b","color":"blue","from":9,"to":1}],"prizes":[{"id":1}],"draws":[{}]}']) expect(parseSetup(raw)).toEqual(EMPTY_SETUP);
  });
});
