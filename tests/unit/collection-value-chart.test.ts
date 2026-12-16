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

  it("rendert fehlende Tage als getrennte Lücken-Segmente (nie 0 €) und unterdrückt Rendite bei geänderter Basis", () => {
    const recent = filterHistoryRange(sample, "30d", "2026-12-06");
    const layout = buildChartLayout(recent, 320, 104, 10, 12);

    // 01+02 bilden Segment 1, Lücke über 03+04, 05+06 bilden Segment 2
    expect(layout.segments).toHaveLength(2);
    expect(layout.minCents).toBe(12000); // niemals auf 0 € gezogen!
    expect(layout.maxCents).toBe(15300);
    // Weil sich basisHash im Zeitraum von h1 → h2 geändert hat, darf KEINE Gewinn-/Verlust-Rendite berechnet werden
    expect(layout.deltaCents).toBeNull();
    expect(layout.deltaPct).toBeNull();
    expect(layout.deltaSuppressedReason).toBe("basis_changed");

    expect(layout.points[2].day).toBe("2026-12-05");
    expect(layout.points[2].followsGap).toBe(true);
    // Trotz identischer Kartenanzahl (5 → 5) erkennt basisHash die geänderte Bewertungsgrundlage!
    expect(layout.points[2].basisChanged).toBe(true);
    expect(layout.points[1].basisChanged).toBe(false);
    expect(layout.points[3].basisChanged).toBe(false);
  });

  it("berechnet Gewinn-/Verlust-Rendite nur bei durchgehend unveränderter Basis ohne Bewertungslücke", () => {
    const pureMarket = buildChartLayout([
      { day: "2026-12-01", totalCents: 10000, valuedCount: 5, cardCount: 5, basisHash: "h1" },
      { day: "2026-12-02", totalCents: 11250, valuedCount: 5, cardCount: 5, basisHash: "h1" },
    ]);
    expect(pureMarket.deltaCents).toBe(1250);
    expect(pureMarket.deltaPct).toBe(12.5);
    expect(pureMarket.deltaSuppressedReason).toBeNull();

    // Bewertungslücke (valuedCount < cardCount) → KEINE Rendite anzeigen
    const withGap = buildChartLayout([
      { day: "2026-12-01", totalCents: 10000, valuedCount: 4, cardCount: 5, basisHash: "h1" },
      { day: "2026-12-02", totalCents: 12000, valuedCount: 5, cardCount: 5, basisHash: "h1" },
    ]);
    expect(withGap.deltaCents).toBeNull();
    expect(withGap.deltaPct).toBeNull();
    expect(withGap.deltaSuppressedReason).toBe("valuation_gap");

    // Unbekannte Basis (basisHash === null) → KEINE Rendite anzeigen
    const unknownBasis = buildChartLayout([
      { day: "2026-12-01", totalCents: 10000, valuedCount: 5, cardCount: 5, basisHash: null },
      { day: "2026-12-02", totalCents: 11000, valuedCount: 5, cardCount: 5, basisHash: null },
    ]);
    expect(unknownBasis.deltaCents).toBeNull();
    expect(unknownBasis.deltaPct).toBeNull();
    expect(unknownBasis.deltaSuppressedReason).toBe("basis_changed");
  });

  it("behandelt leere und einzelne Tagespunkte sicher ohne NaN", () => {
    expect(buildChartLayout([])).toEqual({
      points: [],
      segments: [],
      minCents: 0,
      maxCents: 0,
      deltaCents: null,
      deltaPct: null,
      deltaSuppressedReason: null,
    });
    const single = buildChartLayout([sample[0]]);
    expect(single.points).toHaveLength(1);
    expect(single.segments).toEqual([]);
    expect(single.deltaCents).toBeNull();
    expect(single.deltaSuppressedReason).toBeNull();
    expect(Number.isFinite(single.points[0].x)).toBe(true);
    expect(Number.isFinite(single.points[0].y)).toBe(true);
  });
});
