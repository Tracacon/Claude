import { describe, expect, it } from "vitest";
import { buildChartLayout, filterHistoryRange } from "@/lib/collection-value-chart";

describe("Sammlungswert-Verlaufskurve (Paket C)", () => {
  const sample = [
    { day: "2026-10-01", totalCents: 10000, valuedCount: 5, cardCount: 5, basisHash: "h1" },
    { day: "2026-12-01", totalCents: 12000, valuedCount: 5, cardCount: 5, basisHash: "h1" },
    { day: "2026-12-02", totalCents: 12500, valuedCount: 5, cardCount: 5, basisHash: "h1" },
    // 2026-12-03 und 2026-12-04 fehlen bewusst → echte Lücke, niemals 0 €!
    { day: "2026-12-05", totalCents: 15000, valuedCount: 5, cardCount: 5, basisHash: "h2" }, // gleiche Kartenanzahl, aber geänderte Bewertungsgrundlage!
    { day: "2026-12-06", totalCents: 15300, valuedCount: 5, cardCount: 5, basisHash: "h2" },
  ];

  it("filtert Zeiträume sauber auf echte aufgezeichnete Tage", () => {
    expect(filterHistoryRange(sample, "30d", "2026-12-06").map((p) => p.day)).toEqual([
      "2026-12-01",
      "2026-12-02",
      "2026-12-05",
      "2026-12-06",
    ]);
    expect(filterHistoryRange(sample, "90d", "2026-12-06")).toHaveLength(5);
    expect(filterHistoryRange(sample, "all")).toHaveLength(5);
    expect(filterHistoryRange([], "30d")).toEqual([]);
  });

  it("rendert fehlende Tage als getrennte Lücken-Segmente (nie 0 €) und markiert geänderte Bewertungsgrundlage", () => {
    const recent = filterHistoryRange(sample, "30d", "2026-12-06");
    const layout = buildChartLayout(recent, 320, 104, 10, 12);

    // 01+02 bilden Segment 1, Lücke über 03+04, 05+06 bilden Segment 2
    expect(layout.segments).toHaveLength(2);
    expect(layout.minCents).toBe(12000); // niemals auf 0 € gezogen!
    expect(layout.maxCents).toBe(15300);
    expect(layout.deltaCents).toBe(3300);
    expect(layout.deltaPct).toBe(27.5);

    expect(layout.points[2].day).toBe("2026-12-05");
    expect(layout.points[2].followsGap).toBe(true);
    // Trotz identischer Kartenanzahl (5 → 5) erkennt basisHash die geänderte Bewertungsgrundlage!
    expect(layout.points[2].basisChanged).toBe(true);
    expect(layout.points[1].basisChanged).toBe(false);
    expect(layout.points[3].basisChanged).toBe(false);
  });

  it("behandelt leere und einzelne Tagespunkte sicher ohne NaN", () => {
    expect(buildChartLayout([])).toEqual({
      points: [],
      segments: [],
      minCents: 0,
      maxCents: 0,
      deltaCents: 0,
      deltaPct: null,
    });
    const single = buildChartLayout([sample[0]]);
    expect(single.points).toHaveLength(1);
    expect(single.segments).toEqual([]);
    expect(Number.isFinite(single.points[0].x)).toBe(true);
    expect(Number.isFinite(single.points[0].y)).toBe(true);
  });
});
