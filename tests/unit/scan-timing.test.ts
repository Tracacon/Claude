import { describe, expect, it } from "vitest";
import { summarizeTiming } from "@/components/scan/scan-timing";
import type { ScanItem } from "@/components/scan/scan-types";

const item = (timing?: ScanItem["timing"]): ScanItem => ({
  key: Math.random().toString(36),
  thumb: null,
  reading: null,
  hits: [],
  picked: -1,
  sure: false,
  language: null,
  variant: null,
  condition: null,
  quantity: 1,
  pocket: null,
  timing,
});

describe("summarizeTiming", () => {
  it("ohne Messung: nichts", () => {
    expect(summarizeTiming([item()])).toBeNull();
  });

  it("Durchschnitt, langsamste Karte und KI-Anteil", () => {
    const s = summarizeTiming([
      item({ shot: 400, wait: 0, request: 1000, server: { claim: 100, image: 600, reading: null, info: 200, total: 800 } }),
      item({ shot: 600, wait: 500, request: 3000, server: { claim: 120, image: 700, reading: 1800, info: 100, total: 2600 } }),
      item(),
    ])!;
    expect(s.count).toBe(2);
    expect(s.result).toBe(2250);
    expect(s.slowest).toBe(3500);
    expect(s.shot).toBe(500);
    expect(s.upload).toBe(300);
    expect(s.claim).toBe(110);
    expect(s.image).toBe(650);
    expect(s.reading).toBe(1800);
    expect(s.withReading).toBe(1);
  });

  it("Server ohne Zeitangabe: ganze Anfrage zählt als Übertragung", () => {
    const s = summarizeTiming([item({ shot: 0, wait: 0, request: 900, server: null })])!;
    expect(s.upload).toBe(900);
    expect(s.claim).toBeNull();
  });
});
