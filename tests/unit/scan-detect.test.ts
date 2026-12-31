import { describe, expect, it } from "vitest";
import { contrast, detect, emptyPocket, sharpness, difference, frameRect, initialDetector, markBlank, pocketQuads, quadMapper, warpQuad, CARD_RATIO, SIG_H, SIG_W } from "@/lib/scan-detect";

const N = SIG_W * SIG_H;
/** Testbild: Muster mit Startwert, damit sich zwei Karten deutlich unterscheiden */
const pattern = (seed: number) => Uint8ClampedArray.from({ length: N }, (_, i) => ((i * 37 + seed * 101) % 200) + 20);
const flat = (v: number) => new Uint8ClampedArray(N).fill(v);

describe("Bildvergleich", () => {
  it("gleiche Bilder haben keinen Unterschied, auch bei anderer Helligkeit", () => {
    const a = pattern(1);
    expect(difference(a, a)).toBe(0);
    const brighter = a.map((v) => v + 10);
    expect(difference(a, brighter)).toBeLessThan(1);
    expect(difference(a, pattern(2))).toBeGreaterThan(20);
  });
  it("eine einfarbige Fläche hat keinen Kontrast", () => {
    expect(contrast(flat(128))).toBe(0);
    expect(contrast(pattern(1))).toBeGreaterThan(14);
  });
});

describe("Erkennung einer neuen, ruhig liegenden Karte", () => {
  function feed(frames: Uint8ClampedArray[]) {
    let s = initialDetector();
    const shots: number[] = [];
    frames.forEach((f, i) => {
      const r = detect(s, f);
      s = r.state;
      if (r.capture) shots.push(i);
    });
    return { shots, state: s };
  }

  it("fotografiert erst, wenn die Karte ein paar Bilder lang ruhig liegt – und nur einmal", () => {
    const a = pattern(1);
    const { shots } = feed([a, a, a, a, a, a, a, a]);
    expect(shots).toEqual([3]);
  });
  it("leerer Rahmen löst nichts aus", () => {
    expect(feed(Array(10).fill(flat(90))).shots).toEqual([]);
  });
  it("nächste Karte wird wieder fotografiert", () => {
    const a = pattern(1);
    const b = pattern(2);
    expect(feed([a, a, a, a, a, b, b, b, b, b]).shots).toEqual([3, 8]);
  });
  it("die gleiche Karte noch einmal (zweites Exemplar) wird erkannt, wenn dazwischen etwas anderes zu sehen war", () => {
    const a = pattern(1);
    const empty = flat(60);
    expect(feed([a, a, a, a, empty, empty, a, a, a, a]).shots).toEqual([3, 9]);
  });
  it("Karte in der Hand: leichtes Zittern verhindert das Foto nicht", () => {
    const a = pattern(1);
    // Jedes Bild weicht etwas ab (wie eine zitternde Hand), bleibt aber unter der Ruhe-Schwelle
    const shaky = (k: number) => a.map((v, i) => v + ((i + k) % 3 === 0 ? 7 : -3));
    const frames = [a, shaky(1), shaky(2), shaky(3), shaky(4), shaky(5)];
    expect(frames.slice(2).every((f, i) => difference(frames[i + 1], f) > 5 && difference(frames[i + 1], f) < 8)).toBe(true);
    expect(feed(frames).shots.length).toBe(1);
  });
  it("Karte in der Hand verrutscht langsam: kein zweites Foto derselben Karte", () => {
    // Bild wandert in kleinen Schritten immer weiter vom gescannten Bild weg, ohne schnelle Bewegung
    const steps = Array.from({ length: 40 }, (_, k) => pattern(1).map((v, i) => Math.min(255, v + ((i * 7 + k) % 11) * k * 0.25)));
    const frames = [...Array(4).fill(steps[0]), ...steps.flatMap((f) => [f, f, f, f])];
    const { shots } = feed(frames);
    expect(steps.slice(1).every((f, k) => difference(steps[k], f) < 20)).toBe(true);
    expect(difference(steps[0], steps[39])).toBeGreaterThan(16);
    expect(shots).toEqual([3]);
  });
  it("als leer markierte Bilder werden übersprungen", () => {
    const a = pattern(1);
    let s = markBlank(initialDetector(), a);
    let shots = 0;
    for (let i = 0; i < 8; i++) {
      const r = detect(s, a);
      s = r.state;
      if (r.capture) shots++;
    }
    expect(shots).toBe(0);
  });
});

describe("Schärfe", () => {
  it("scharfe Kanten ergeben einen höheren Wert als weiche Übergänge", () => {
    const w = 40;
    const h = 20;
    const sharp = Uint8ClampedArray.from({ length: w * h }, (_, i) => ((i % w) % 8 < 4 ? 30 : 220));
    const soft = Uint8ClampedArray.from({ length: w * h }, (_, i) => 125 + 95 * Math.sin(((i % w) / 8) * 2 * Math.PI));
    expect(sharpness(sharp, w, h)).toBeGreaterThan(sharpness(soft, w, h) * 3);
    expect(sharpness(new Uint8ClampedArray(w * h).fill(128), w, h)).toBe(0);
    expect(sharpness(sharp, 2, 2)).toBe(0);
  });
});

describe("Rahmen und Binder-Seite", () => {
  it("Rahmen hat Kartenformat und liegt mittig", () => {
    const r = frameRect(1920, 1080);
    expect(r.w / r.h).toBeCloseTo(CARD_RATIO, 5);
    expect(r.x + r.w / 2).toBeCloseTo(960, 5);
    expect(r.h).toBeCloseTo(864, 5);
  });
  it("Vierecke werden richtig abgebildet (auch schräg)", () => {
    const quad: [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }] = [
      { x: 10, y: 20 },
      { x: 110, y: 10 },
      { x: 130, y: 160 },
      { x: 0, y: 150 },
    ];
    const m = quadMapper(quad);
    for (const [u, v, p] of [[0, 0, quad[0]], [1, 0, quad[1]], [1, 1, quad[2]], [0, 1, quad[3]]] as const) {
      const r = m(u, v);
      expect(r.x).toBeCloseTo(p.x, 6);
      expect(r.y).toBeCloseTo(p.y, 6);
    }
  });
  it("teilt eine gerade Seite in 9 gleich große Fächer", () => {
    const cells = pocketQuads([{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 600 }, { x: 0, y: 600 }], 0);
    expect(cells).toHaveLength(9);
    expect(cells[4][0].x).toBeCloseTo(100);
    expect(cells[4][0].y).toBeCloseTo(200);
    expect(cells[8][2].x).toBeCloseTo(300);
    expect(cells[8][2].y).toBeCloseTo(600);
  });
  it("schneidet ein Fach aus dem Bild aus", () => {
    // 4 × 4 Bild: linke Hälfte schwarz, rechte weiß
    const w = 4;
    const data = new Uint8ClampedArray(w * w * 4);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) data.fill(x >= 2 ? 255 : 0, (y * w + x) * 4, (y * w + x) * 4 + 3);
    const out = warpQuad({ data, width: w, height: w }, [{ x: 2, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 2, y: 4 }], 2, 2);
    expect([...out.filter((_, i) => i % 4 === 0)]).toEqual([255, 255, 255, 255]);
  });
});

describe("Leeres Fach einer Binder-Seite", () => {
  const W = 240, H = 336;
  const image = (at: (x: number, y: number) => number) => {
    const data = new Uint8ClampedArray(W * H * 4).fill(255);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.fill(at(x, y), (y * W + x) * 4, (y * W + x) * 4 + 3);
    return data;
  };
  it("erkennt geprägte Folie mit hellen Punkten, schwacher Spiegelung und Naht am Rand als leer", () => {
    expect(emptyPocket(image((x, y) => (x < 12 ? 230 : x % 5 === 0 && y % 5 === 0 ? 190 : 45 + (x / W) * 35)), W, H)).toBe(true);
  });
  it("hält eine dunkle Karte nicht für ein leeres Fach", () => {
    expect(emptyPocket(image((x, y) => (y < H * 0.5 ? 60 + ((x >> 5) % 3) * 45 : 55)), W, H)).toBe(false);
  });
});
