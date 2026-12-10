import type { ScanItem } from "./scan-types";

export type TimingSummary = {
  /** Karten mit Messung */
  count: number;
  /** Durchschnitt vom Foto bis zum Ergebnis (ms) */
  result: number;
  /** Langsamste Karte vom Foto bis zum Ergebnis (ms) */
  slowest: number;
  /** Durchschnitte der Schritte (ms); null = kein Wert */
  shot: number;
  wait: number;
  upload: number;
  claim: number | null;
  image: number | null;
  /** Durchschnitt über die Karten, die auf die KI-Lesung warten mussten */
  reading: number | null;
  info: number | null;
  /** So viele Karten mussten auf die KI-Lesung warten */
  withReading: number;
};

const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

/** Tempo-Messung der gescannten Karten zusammenfassen (null, wenn keine Karte gemessen wurde) */
export function summarizeTiming(items: readonly ScanItem[]): TimingSummary | null {
  const timed = items.map((it) => it.timing).filter((x): x is NonNullable<ScanItem["timing"]> => !!x);
  if (timed.length === 0) return null;
  // Ab dem Foto: Warten in der Schlange + Anfrage (das Foto selbst ist da schon gemacht)
  const results = timed.map((x) => x.wait + x.request);
  const servers = timed.map((x) => x.server).filter((x): x is NonNullable<typeof x> => !!x);
  const readings = servers.map((x) => x.reading).filter((x): x is number => x !== null);
  return {
    count: timed.length,
    result: avg(results)!,
    slowest: Math.max(...results),
    shot: avg(timed.map((x) => x.shot))!,
    wait: avg(timed.map((x) => x.wait))!,
    // Hochladen und Antwort: Anfrage minus Zeit auf dem Server
    upload: avg(timed.map((x) => Math.max(0, x.request - (x.server?.total ?? 0))))!,
    claim: avg(servers.map((x) => x.claim)),
    image: avg(servers.map((x) => x.image).filter((x): x is number => x !== null)),
    reading: avg(readings),
    info: avg(servers.map((x) => x.info)),
    withReading: readings.length,
  };
}
