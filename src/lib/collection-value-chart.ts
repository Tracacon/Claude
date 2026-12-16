import type { CollectionHistoryPoint } from "@/lib/collection-value";

export type ChartRange = "30d" | "90d" | "1y" | "all";

const DAY_MS = 24 * 60 * 60_000;

function dayToUtcMs(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

/** Filtert echte aufgezeichnete Verlaufspunkte auf den gewählten Zeitraum. */
export function filterHistoryRange(
  points: CollectionHistoryPoint[],
  range: ChartRange,
  referenceDay?: string,
): CollectionHistoryPoint[] {
  if (points.length === 0 || range === "all") return points;
  const anchorMs = dayToUtcMs(referenceDay ?? points[points.length - 1].day);
  if (Number.isNaN(anchorMs)) return points;
  const days = range === "30d" ? 30 : range === "90d" ? 90 : 365;
  const cutoff = anchorMs - days * DAY_MS;
  return points.filter((p) => dayToUtcMs(p.day) >= cutoff);
}

export type ChartPoint = {
  index: number;
  day: string;
  totalCents: number;
  valuedCount: number;
  cardCount: number;
  x: number;
  y: number;
  /** true, wenn sich Bestand, Inseratspreis oder eigener Schätzwert ggü. dem vorigen Punkt geändert hat */
  basisChanged: boolean;
  /** true, wenn zwischen dem vorigen Punkt und diesem mindestens ein Kalendertag fehlt */
  followsGap: boolean;
};

export type DeltaSuppressionReason = "basis_changed" | "valuation_gap" | null;

export type ChartLayout = {
  points: ChartPoint[];
  /** Getrennte SVG-Linien-Segmente (Lücken bleiben echte Lücken, niemals 0 €) */
  segments: string[];
  minCents: number;
  maxCents: number;
  /** Nur belegt, wenn über den gesamten sichtbaren Zeitraum Basis unverändert und vollständig bewertet ist */
  deltaCents: number | null;
  deltaPct: number | null;
  /** Grund, warum keine Gewinn-/Verlust-Rendite angezeigt wird */
  deltaSuppressedReason: DeltaSuppressionReason;
};

/**
 * Berechnet SVG-Koordinaten und Segmente aus echten Tageswerten.
 * Fehlende Tage (> 1 Kalendertag Abstand) beginnen ein neues Segment und werden niemals mit 0 € aufgefüllt.
 * Eine Gewinn-/Verlustanzeige (Rendite) wird nur berechnet, wenn über den gesamten sichtbaren Zeitraum
 * weder die Bewertungsgrundlage (`basisHash` / `cardCount`) geändert noch eine Bewertungslücke (`valuedCount < cardCount`) vorhanden ist.
 */
export function buildChartLayout(
  rawPoints: CollectionHistoryPoint[],
  width = 320,
  height = 110,
  padX = 10,
  padY = 12,
): ChartLayout {
  if (rawPoints.length === 0) {
    return {
      points: [],
      segments: [],
      minCents: 0,
      maxCents: 0,
      deltaCents: null,
      deltaPct: null,
      deltaSuppressedReason: null,
    };
  }

  const times = rawPoints.map((p) => dayToUtcMs(p.day));
  const minTime = times[0];
  const maxTime = times[times.length - 1];
  const timeSpan = Math.max(DAY_MS, maxTime - minTime);

  const values = rawPoints.map((p) => p.totalCents);
  const minCents = Math.min(...values);
  const maxCents = Math.max(...values);
  const valueSpan = maxCents - minCents;

  const innerW = Math.max(1, width - padX * 2);
  const innerH = Math.max(1, height - padY * 2);

  const chartPoints: ChartPoint[] = rawPoints.map((p, i) => {
    const x =
      rawPoints.length === 1
        ? width / 2
        : padX + ((times[i] - minTime) / timeSpan) * innerW;
    const y =
      valueSpan === 0
        ? height / 2
        : padY + (1 - (p.totalCents - minCents) / valueSpan) * innerH;
    const prev = i > 0 ? rawPoints[i - 1] : null;
    const followsGap = prev !== null && times[i] - times[i - 1] > DAY_MS * 1.5;
    const basisChanged =
      prev !== null &&
      ((p.basisHash !== null && prev.basisHash !== null && p.basisHash !== prev.basisHash) ||
        p.cardCount !== prev.cardCount);

    return {
      index: i,
      day: p.day,
      totalCents: p.totalCents,
      valuedCount: p.valuedCount,
      cardCount: p.cardCount,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      basisChanged,
      followsGap,
    };
  });

  const segments: string[] = [];
  let current: ChartPoint[] = [];
  for (const pt of chartPoints) {
    if (pt.followsGap && current.length > 0) {
      if (current.length >= 2) {
        segments.push(current.map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x} ${p.y}`).join(" "));
      }
      current = [pt];
    } else {
      current.push(pt);
    }
  }
  if (current.length >= 2) {
    segments.push(current.map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x} ${p.y}`).join(" "));
  }

  let deltaCents: number | null = null;
  let deltaPct: number | null = null;
  let deltaSuppressedReason: DeltaSuppressionReason = null;

  if (rawPoints.length >= 2) {
    const firstPoint = rawPoints[0];
    const lastPoint = rawPoints[rawPoints.length - 1];
    const hasBasisChange = rawPoints.some(
      (p) =>
        p.basisHash === null ||
        p.basisHash !== firstPoint.basisHash ||
        p.cardCount !== firstPoint.cardCount,
    );
    const hasValuationGap = rawPoints.some(
      (p) => p.valuedCount < p.cardCount || p.valuedCount !== firstPoint.valuedCount,
    );

    if (hasBasisChange) {
      deltaSuppressedReason = "basis_changed";
    } else if (hasValuationGap) {
      deltaSuppressedReason = "valuation_gap";
    } else {
      deltaCents = lastPoint.totalCents - firstPoint.totalCents;
      deltaPct = firstPoint.totalCents > 0 ? Math.round((deltaCents / firstPoint.totalCents) * 1000) / 10 : null;
    }
  }

  return { points: chartPoints, segments, minCents, maxCents, deltaCents, deltaPct, deltaSuppressedReason };
}
