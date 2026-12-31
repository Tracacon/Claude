import { describe, expect, it } from "vitest";
import { priceLines } from "@/lib/slab-market";

describe("Linien der Preiskurve", () => {
  it("nimmt runde Werte, die alle Preise einschließen", () => {
    expect(priceLines([80, 132, 99])).toEqual([80, 100, 120, 140]);
    for (const list of [[0.4, 0.55, 0.47], [3, 3.1], [12, 9800], [140, 80], [999, 1001]]) {
      const lines = priceLines(list);
      expect(lines[0]).toBeLessThanOrEqual(Math.min(...list));
      expect(lines[lines.length - 1]).toBeGreaterThanOrEqual(Math.max(...list));
      expect(lines.length).toBeGreaterThanOrEqual(3);
      expect(lines.length).toBeLessThanOrEqual(6);
    }
  });
  it("kommt mit lauter gleichen Preisen zurecht", () => {
    const lines = priceLines([50, 50, 50]);
    expect(lines[0]).toBeLessThan(50);
    expect(lines[lines.length - 1]).toBeGreaterThan(50);
  });
});
