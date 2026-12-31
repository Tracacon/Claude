import { describe, expect, it } from "vitest";
import { DRAW_REVEAL_SECONDS, DRAW_SOUND_SECONDS, renderDrawSound } from "@/lib/number-draw-sound";

const rate = 48000;
const rms = (samples: Float32Array, from: number, to: number) => {
  const part = samples.subarray(Math.round(from * rate), Math.round(to * rate));
  return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length);
};

describe("Bühnen-Trommelwirbel", () => {
  it("steigert den Wirbel, pausiert vor der Enthüllung und setzt den Akzent passend", () => {
    const s = renderDrawSound(rate);
    expect(s.length).toBe(Math.ceil(rate * DRAW_SOUND_SECONDS));
    expect(rms(s, 5.2, 6.5)).toBeGreaterThan(rms(s, .1, 1.4) * 2);
    expect(rms(s, 6.85, DRAW_REVEAL_SECONDS)).toBe(0);
    expect(rms(s, DRAW_REVEAL_SECONDS + .03, DRAW_REVEAL_SECONDS + .3)).toBeGreaterThan(.1);
    expect(s.every(v => Number.isFinite(v) && Math.abs(v) < .85)).toBe(true);
    expect(Math.abs(s[s.length - 1])).toBeLessThan(.001);
  });
  it("erzeugt eine kurze Soundprobe, unabhängig vom Lostopf", () => {
    const s = renderDrawSound(rate, true);
    expect(s.length / rate).toBeCloseTo(1.48);
    expect(rms(s, .11, .38)).toBeGreaterThan(.1);
    expect(rms(s, 0, .07)).toBe(0);
    expect(renderDrawSound(rate, true)).toEqual(s);
  });
});
