import { quadMapper, type Point } from "./scan-detect";

export type PageQuad = [Point, Point, Point, Point];

/** Höhe des verkleinerten Fotos für die Suche */
const WORK_H = 320;
/** Kartenmaße und mögliche Abstände zwischen zwei Karten in Millimetern (je nach Binder und Hülle) */
const CARD_W = 63;
const CARD_H = 88;
const GAPS = [3, 6, 9];
/** Ab dieser Helligkeitsänderung (je Bildpunkt) zählt eine Stelle voll als Kante */
const EDGE_FULL = 26;
/** Punkte je Kartenkante: beim groben Suchen wenige, beim Nachziehen mehr */
const COARSE = [0.2, 0.4, 0.6, 0.8];
const FINE = [0.06, 0.14, 0.22, 0.3, 0.38, 0.46, 0.54, 0.62, 0.7, 0.78, 0.86, 0.94];

/** Ab diesem Wert gilt die Seite als gefunden (Fotos echter Binder: 0,76 bis 0,96) */
export const PAGE_SURE = 0.7;

type Edges = { w: number; h: number; across: Float32Array; down: Float32Array };

/** Foto verkleinern und Kanten bestimmen: across = Kanten links/rechts einer Karte, down = oben/unten */
function edgesOf(src: { data: Uint8ClampedArray; width: number; height: number }): Edges {
  const h = Math.min(WORK_H, src.height);
  const w = Math.max(1, Math.round((src.width / src.height) * h));
  const gray = new Float32Array(w * h);
  // Mehrere Punkte je Feld mitteln (glättet Rauschen und Folie)
  const N = 4;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let j = 0; j < N; j++) {
        const sy = Math.min(src.height - 1, Math.floor(((y + (j + 0.5) / N) / h) * src.height));
        for (let i = 0; i < N; i++) {
          const sx = Math.min(src.width - 1, Math.floor(((x + (i + 0.5) / N) / w) * src.width));
          const p = (sy * src.width + sx) * 4;
          sum += 0.299 * src.data[p] + 0.587 * src.data[p + 1] + 0.114 * src.data[p + 2];
        }
      }
      gray[y * w + x] = sum / (N * N);
    }
  }
  const across = new Float32Array(w * h);
  const down = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const a = Math.abs(gray[i + 1] - gray[i - 1] + (gray[i + 1 - w] - gray[i - 1 - w] + gray[i + 1 + w] - gray[i - 1 + w]) / 2) / 2;
      const d = Math.abs(gray[i + w] - gray[i - w] + (gray[i + w - 1] - gray[i - w - 1] + gray[i + w + 1] - gray[i - w + 1]) / 2) / 2;
      across[i] = Math.min(1, a / EDGE_FULL);
      down[i] = Math.min(1, d / EDGE_FULL);
    }
  }
  return { w, h, across, down };
}

/** Kanten verbreitern, damit die grobe Suche sie nicht zwischen zwei Schritten verpasst */
function spread(src: Float32Array, w: number, h: number, step: number, reach: number) {
  const out = new Float32Array(src.length);
  for (let i = 0; i < w * h; i++) {
    let best = 0;
    for (let k = -reach; k <= reach; k++) {
      const j = i + k * step;
      if (j >= 0 && j < src.length) best = Math.max(best, src[j] * (1 - Math.abs(k) / (reach + 1)));
    }
    out[i] = best;
  }
  return out;
}

/** Wie gut liegen die Kanten von 3 × 3 Karten auf Kanten im Foto? (0 bis 1) */
function fit(e: Edges, q: PageQuad, gap: number, samples: readonly number[]): number {
  const map = quadMapper(q);
  const totalW = 3 * CARD_W + 2 * gap;
  const totalH = 3 * CARD_H + 2 * gap;
  const at = (field: Float32Array, u: number, v: number) => {
    const p = map(u, v);
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    return x < 0 || y < 0 || x >= e.w || y >= e.h ? 0 : field[y * e.w + x];
  };
  let sum = 0;
  for (let k = 0; k < 3; k++) {
    const u0 = (k * (CARD_W + gap)) / totalW;
    const v0 = (k * (CARD_H + gap)) / totalH;
    const u1 = u0 + CARD_W / totalW;
    const v1 = v0 + CARD_H / totalH;
    for (let m = 0; m < 3; m++) {
      const v = (m * (CARD_H + gap)) / totalH;
      const u = (m * (CARD_W + gap)) / totalW;
      for (const s of samples) {
        const vs = v + (s * CARD_H) / totalH;
        const us = u + (s * CARD_W) / totalW;
        sum += at(e.across, u0, vs) + at(e.across, u1, vs) + at(e.down, us, v0) + at(e.down, us, v1);
      }
    }
  }
  return sum / (36 * samples.length);
}

/**
 * Sucht auf dem Foto einer Binder-Seite die äußeren Ecken der 3 × 3 Karten: zuerst grob mit geraden Rahmen in
 * allen Größen und Lagen, dann werden die vier Ecken der besten Rahmen einzeln nachgezogen (schräg fotografiert).
 * score: Anteil der Kartenkanten, die auf Kanten im Foto liegen. Das Mitglied kann die Ecken danach noch verschieben.
 */
export function findPage(src: { data: Uint8ClampedArray; width: number; height: number }): { quad: PageQuad; score: number } | null {
  if (src.width < 60 || src.height < 60) return null;
  const e = edgesOf(src);
  const wide = (r: number): Edges => ({ ...e, across: spread(e.across, e.w, e.h, 1, r), down: spread(e.down, e.w, e.h, e.w, r) });
  const coarse = wide(4);
  const starts: { q: PageQuad; gap: number; s: number }[] = [];
  const step = e.h / 64;
  for (const gap of GAPS) {
    const ratio = (3 * CARD_W + 2 * gap) / (3 * CARD_H + 2 * gap);
    for (let h = e.h * 1.0; h > e.h * 0.5; h -= step) {
      const w = h * ratio;
      if (w > e.w * 1.02) continue;
      for (let y = -0.01 * e.h; y + h <= e.h * 1.01; y += step) {
        for (let x = -0.01 * e.w; x + w <= e.w * 1.01; x += step) {
          const q: PageQuad = [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
          const s = fit(coarse, q, gap, COARSE);
          if (starts.length < 12 || s > starts[starts.length - 1].s) {
            // Fast gleiche Rahmen nicht mehrfach behalten
            const twin = starts.findIndex((o) => Math.abs(o.q[0].x - x) + Math.abs(o.q[0].y - y) + Math.abs(o.q[2].x - x - w) + Math.abs(o.q[2].y - y - h) < step * 5);
            if (twin >= 0) {
              if (starts[twin].s >= s) continue;
              starts.splice(twin, 1);
            }
            starts.push({ q, gap, s });
            starts.sort((a, b) => b.s - a.s);
            starts.length = Math.min(starts.length, 12);
          }
        }
      }
    }
  }
  let best: { q: PageQuad; s: number } | null = null;
  const levels = [
    { field: wide(3), steps: [6, 3] },
    { field: wide(1), steps: [2, 1, 0.5] },
  ];
  for (const start of starts) {
    let { q, gap } = start;
    let s = 0;
    for (const { field, steps } of levels) {
      s = fit(field, q, gap, FINE);
      for (const d of steps) {
        for (let round = 0; round < 12; round++) {
          let moved = false;
          const attempt = (nq: PageQuad, ng: number) => {
            const ns = fit(field, nq, ng, FINE);
            if (ns > s + 1e-6) {
              q = nq;
              gap = ng;
              s = ns;
              moved = true;
            }
          };
          // Je Ecke, je Seite und das Ganze verschieben
          for (const set of [[0], [1], [2], [3], [0, 1], [1, 2], [2, 3], [3, 0], [0, 1, 2, 3]]) {
            for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d]]) {
              attempt(q.map((p, i) => (set.includes(i) ? { x: p.x + dx, y: p.y + dy } : p)) as PageQuad, gap);
            }
          }
          for (const dg of [1, -1]) if (gap + dg >= 1 && gap + dg <= 14) attempt(q, gap + dg);
          if (!moved) break;
        }
      }
    }
    if (!best || s > best.s) best = { q, s };
  }
  if (!best) return null;
  const k = src.height / e.h;
  return { quad: best.q.map((p) => ({ x: Math.min(src.width, Math.max(0, p.x * k)), y: Math.min(src.height, Math.max(0, p.y * k)) })) as PageQuad, score: best.s };
}
