import { describe, expect, it } from "vitest";
import { heartWave, pillTransition, settleHeart, type HeartState } from "@/lib/motion";

function run(goal: number, ms: number, from: HeartState) {
  const s = { ...from };
  let t = 0;
  let frames = 0;
  while (!settleHeart(s, goal, ms)) {
    t += ms;
    if (++frames > 600) throw new Error("kommt nicht zur Ruhe");
  }
  return { s, t };
}

describe("Bewegungen", () => {
  it("füllt das Herz ganz und kommt zur Ruhe, auf 60 und 120 Hertz etwa gleich schnell", () => {
    const start = { level: 0, speed: 0, amp: 2.2, phase: 0 };
    const a = run(1, 1000 / 60, start);
    const b = run(1, 1000 / 120, start);
    expect(a.s).toMatchObject({ level: 1, amp: 0, speed: 0 });
    expect(a.t).toBeLessThan(2500);
    expect(Math.abs(a.t - b.t)).toBeLessThan(400);
  });
  it("leert das Herz wieder, auch nach einer langen Pause des Browsers", () => {
    expect(run(0, 5000, { level: 1, speed: 0, amp: 2.2, phase: 0 }).s.level).toBe(0);
  });
  it("zeichnet leer unterhalb und voll oberhalb der Herzform (4,5 bis 20,5)", () => {
    const y = (l: number) => Number(heartWave(l, 0, 0).match(/L-1 ([\d.]+)/)![1]);
    expect(y(0)).toBeGreaterThan(20.5);
    expect(y(1)).toBeLessThan(4.5);
  });
  it("lässt in Laufrichtung die vordere Kante zuerst los", () => {
    expect(pillTransition(0, 100)).toMatch(/^right \.2s/);
    expect(pillTransition(100, 0)).toMatch(/^left \.2s/);
  });
});
