import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DOODLES, PARK_FRIENDS, SCRAPS, loosePick } from "@/lib/park-friends";

describe("Freunde auf dem Monitor", () => {
  it("findet zu jeder Figur das Bild", () => {
    for (const friend of PARK_FRIENDS) expect(existsSync(`public${friend.src}`), friend.src).toBe(true);
    for (const file of ["axolotl", "axolotl-koerper", "axolotl-arm"]) expect(existsSync(`public/park/${file}.webp`)).toBe(true);
    for (const src of SCRAPS) expect(existsSync(`public${src}`), src).toBe(true);
    expect(new Set(PARK_FRIENDS.map((f) => f.src)).size).toBe(PARK_FRIENDS.length);
  });
  it("mischt frei: kein fester Umlauf, niemand sofort doppelt, niemand fehlt lange", () => {
    let seed = 7;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const items = Array.from({ length: 27 }, (_, i) => i), next = loosePick(items, random);
    const drawn = Array.from({ length: 5400 }, next);
    const seen = new Map<number, number>();
    const gaps: number[] = [];
    drawn.forEach((item, i) => { if (seen.has(item)) gaps.push(i - seen.get(item)!); seen.set(item, i); });
    expect(seen.size).toBe(27);
    expect(Math.min(...gaps)).toBeGreaterThan(3);
    expect(Math.max(...gaps)).toBeLessThan(110);
    // Ein fester Umlauf hätte in jedem Block alle 27; hier wiederholt sich darin fast immer etwas.
    const full = Array.from({ length: 200 }, (_, i) => new Set(drawn.slice(i * 27, i * 27 + 27)).size).filter((n) => n === 27);
    expect(full.length).toBeLessThan(10);
  });
  it("kommt auch mit einer einzigen Figur aus", () => {
    const next = loosePick(["a"]);
    expect([next(), next()]).toEqual(["a", "a"]);
  });
  it("hat nur gültige Strichzeichnungen", () => {
    for (const [name, path] of Object.entries(DOODLES)) expect(path, name).toMatch(/^M[-\d. MLCZ]+$/);
  });
});
