import { describe, expect, it } from "vitest";
import { quadMapper } from "../../src/lib/scan-detect";
import { PAGE_SURE, findPage, type PageQuad } from "../../src/lib/scan-page";

const W = 600;
const H = 800;

/** Nachgestellte Binder-Seite: helle Karten mit Bildkasten auf dunklem Grund, schräg fotografiert */
function page(quad: PageQuad, empty: number[] = []) {
  const data = new Uint8ClampedArray(W * H * 4).fill(28);
  const put = (x: number, y: number, v: number) => {
    const i = (Math.round(y) * W + Math.round(x)) * 4;
    data[i] = data[i + 1] = data[i + 2] = v;
  };
  const map = quadMapper(quad);
  const [tw, th, gap] = [3 * 63 + 12, 3 * 88 + 12, 6];
  for (let k = 0; k < 9; k++) {
    if (empty.includes(k)) continue;
    const u0 = (k % 3) * (63 + gap);
    const v0 = Math.floor(k / 3) * (88 + gap);
    for (let v = 0; v < 88; v += 0.25) {
      for (let u = 0; u < 63; u += 0.25) {
        const p = map((u0 + u) / tw, (v0 + v) / th);
        put(p.x, p.y, u > 5 && u < 58 && v > 10 && v < 45 ? 90 + ((k * 17) % 60) : 205);
      }
    }
  }
  return { data, width: W, height: H };
}
const off = (a: PageQuad, b: PageQuad) => Math.max(...a.map((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y)));
const straight: PageQuad = [{ x: 60, y: 50 }, { x: 540, y: 50 }, { x: 540, y: 710 }, { x: 60, y: 710 }];
const skewed: PageQuad = [{ x: 70, y: 70 }, { x: 530, y: 45 }, { x: 560, y: 740 }, { x: 50, y: 725 }];

describe("Binder-Seite: Karten auf dem Foto selbst finden", () => {
  it("findet eine gerade und eine schräg fotografierte Seite", () => {
    for (const quad of [straight, skewed]) {
      const r = findPage(page(quad))!;
      expect(r.score).toBeGreaterThan(PAGE_SURE);
      expect(off(r.quad, quad)).toBeLessThan(16);
    }
  });

  it("findet die Seite auch mit leeren Fächern", () => {
    const r = findPage(page(skewed, [1, 5]))!;
    expect(r.score).toBeGreaterThan(PAGE_SURE);
    expect(off(r.quad, skewed)).toBeLessThan(20);
  });

  it("behauptet ohne Karten nicht, eine Seite gefunden zu haben", () => {
    expect(findPage(page(straight, [0, 1, 2, 3, 4, 5, 6, 7, 8]))!.score).toBeLessThan(PAGE_SURE);
    expect(findPage(page(straight, [1, 2, 3, 4, 5, 6, 7, 8]))!.score).toBeLessThan(PAGE_SURE);
    expect(findPage({ data: new Uint8ClampedArray(40 * 40 * 4), width: 40, height: 40 })).toBeNull();
  });
});
