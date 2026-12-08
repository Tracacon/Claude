/**
 * Feinvergleich für die Kartenerkennung.
 *
 * Der Bildvergleich über Fingerabdrücke (siehe card-catalog.ts) findet die richtige Karte meist unter den
 * ersten Treffern, aber nicht immer auf Platz 1. Der Feinvergleich legt danach das Foto direkt über jede
 * Kandidaten-Karte und misst, wie gut beide Bildpunkt für Bildpunkt zusammenpassen.
 *
 * Dafür hat jede Karte im Katalog ein kleines Graustufenbild (40 × 56 Punkte, „Feinbild“).
 * Beim Foto ist die Lage der Karte nicht genau bekannt (Rand, leicht schief): Darum wird das Foto in vielen
 * leicht verschobenen, gedrehten und vergrößerten Ausschnitten verglichen und der beste genommen.
 *
 * Keine Abhängigkeiten: läuft im Katalog-Programm (Node), bei Cloudflare und im Browser.
 */

export const DESC_W = 40;
export const DESC_H = 56;
const DESC_N = DESC_W * DESC_H;
/** Bei Änderungen am Feinbild erhöhen: Dann berechnet der Katalog alle Feinbilder neu */
export const DESCRIPTOR_VERSION = 1;
/** Seitenverhältnis einer Karte (63 × 88 mm) */
const CARD_RATIO = 63 / 88;

export type GrayImage = { data: ArrayLike<number>; width: number; height: number };

/** Lage der Karte im Bild: Mitte (Anteil von Breite/Höhe), Kartenhöhe (Anteil der Bildhöhe), Drehung (Grad) */
export type Placement = { cx: number; cy: number; size: number; angle: number };

/** Ein Punkt des Bildes mit weicher Zwischenberechnung zwischen den Bildpunkten */
function sample(img: GrayImage, x: number, y: number): number {
  const { data, width: w, height: h } = img;
  const fx = Math.min(w - 1, Math.max(0, x));
  const fy = Math.min(h - 1, Math.max(0, y));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const ax = fx - x0;
  const ay = fy - y0;
  const top = data[y0 * w + x0] * (1 - ax) + data[y0 * w + x1] * ax;
  const bottom = data[y1 * w + x0] * (1 - ax) + data[y1 * w + x1] * ax;
  return top * (1 - ay) + bottom * ay;
}

/** Feinbild an einer Lage aus dem Bild ausschneiden (je Punkt 2 × 2 Messungen gemittelt, wirkt glättend) */
export function extractPatch(img: GrayImage, p: Placement): Float32Array {
  const ch = p.size * img.height;
  const cw = ch * CARD_RATIO;
  const cx = p.cx * img.width;
  const cy = p.cy * img.height;
  const rad = (p.angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const out = new Float32Array(DESC_N);
  for (let v = 0; v < DESC_H; v++) {
    for (let u = 0; u < DESC_W; u++) {
      let sum = 0;
      for (const dv of [0.25, 0.75]) {
        for (const du of [0.25, 0.75]) {
          const lx = ((u + du) / DESC_W - 0.5) * cw;
          const ly = ((v + dv) / DESC_H - 0.5) * ch;
          sum += sample(img, cx + lx * cos - ly * sin, cy + lx * sin + ly * cos);
        }
      }
      out[v * DESC_W + u] = sum / 4;
    }
  }
  return out;
}

/** Mittelwert abziehen und auf Länge 1 bringen: unabhängig von Helligkeit und Kontrast */
export function standardize(x: ArrayLike<number>): Float32Array {
  const n = x.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += x[i];
  mean /= n;
  let ss = 0;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = x[i] - mean;
    ss += out[i] * out[i];
  }
  const len = Math.sqrt(ss) || 1;
  for (let i = 0; i < n; i++) out[i] /= len;
  return out;
}

/** Feinbild einer Katalogkarte (das ganze Bild ist die Karte), als Bytes zum Speichern */
export function cardDescriptor(img: GrayImage): Uint8Array {
  const patch = standardize(extractPatch(img, { cx: 0.5, cy: 0.5, size: 1, angle: 0 }));
  // Werte liegen bei Länge 1 etwa zwischen −0,06 und 0,06: auf 0–255 strecken
  const scale = Math.sqrt(DESC_N) * 40;
  const out = new Uint8Array(DESC_N);
  for (let i = 0; i < DESC_N; i++) out[i] = Math.max(0, Math.min(255, Math.round(128 + patch[i] * scale)));
  return out;
}

export function encodeDescriptor(d: Uint8Array): string {
  let s = "";
  for (let i = 0; i < d.length; i++) s += String.fromCharCode(d[i]);
  return btoa(s);
}

export function decodeDescriptor(s: string): Float32Array | null {
  try {
    const bin = atob(s);
    if (bin.length !== DESC_N) return null;
    const raw = new Float32Array(DESC_N);
    for (let i = 0; i < DESC_N; i++) raw[i] = bin.charCodeAt(i);
    return standardize(raw);
  } catch {
    return null;
  }
}

function dot(a: Float32Array, b: Float32Array) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/** Lagen, in denen die Karte im Foto liegen kann (Ausschnitt aus dem Kartenrahmen des Scanners) */
export function coarsePlacements(): Placement[] {
  const out: Placement[] = [];
  // Bis 1,03: Ist die Karte schon genau ausgeschnitten (cropToCard), füllt sie das ganze Bild
  for (const size of [0.74, 0.79, 0.84, 0.89, 0.94, 0.99, 1.03]) {
    for (const cx of [0.46, 0.48, 0.5, 0.52, 0.54]) {
      for (const cy of [0.47, 0.5, 0.53]) {
        for (const angle of [-3, 0, 3]) out.push({ cx, cy, size, angle });
      }
    }
  }
  return out;
}

function finePlacements(p: Placement): Placement[] {
  const out: Placement[] = [];
  for (const ds of [-0.025, 0, 0.025]) {
    for (const dx of [-0.01, 0, 0.01]) {
      for (const dy of [-0.015, 0, 0.015]) {
        for (const da of [-1.5, 0, 1.5]) out.push({ cx: p.cx + dx, cy: p.cy + dy, size: p.size + ds, angle: p.angle + da });
      }
    }
  }
  return out;
}

/** Ausschnitte des Fotos, vorbereitet für den Vergleich */
export function photoPatches(img: GrayImage, placements: Placement[]) {
  return placements.map((p) => ({ p, patch: standardize(extractPatch(img, p)) }));
}

export type FineResult = {
  /** Übereinstimmung 0–1 (1 = deckungsgleich) */
  score: number;
  placement: Placement;
};

/**
 * Feinvergleich eines Fotos mit Kandidaten-Karten.
 * Erst grob über viele Lagen, dann um die beste Lage herum genauer.
 */
export function fineCompare(photo: GrayImage, candidates: readonly (Float32Array | null)[]): FineResult[] {
  const coarse = photoPatches(photo, coarsePlacements());
  const results: FineResult[] = candidates.map((d) => {
    if (!d) return { score: 0, placement: coarse[0].p };
    let best = -1;
    let at = coarse[0].p;
    for (const { p, patch } of coarse) {
      const s = dot(patch, d);
      if (s > best) {
        best = s;
        at = p;
      }
    }
    return { score: best, placement: at };
  });
  // Genauer um die besten Lagen der drei stärksten Kandidaten
  const strongest = results
    .map((r, i) => ({ r, i }))
    .sort((a, b) => b.r.score - a.r.score)
    .slice(0, 3);
  const fine = photoPatches(photo, strongest.flatMap(({ r }) => finePlacements(r.placement)));
  return results.map((r, i) => {
    const d = candidates[i];
    if (!d) return r;
    let best = r.score;
    let at = r.placement;
    for (const { p, patch } of fine) {
      const s = dot(patch, d);
      if (s > best) {
        best = s;
        at = p;
      }
    }
    return { score: Math.max(0, best), placement: at };
  });
}

/**
 * Gesamtwertung aus Fingerabdruck (Bildvergleich) und Feinvergleich.
 * Selbsttest mit 300 verfälschten Kartenbildern (Dezember 2026): Der Feinvergleich allein ist am besten
 * (Pokémon 97 %, One Piece 95 % auf Platz 1; Bildvergleich allein 59 % / 69 %). Der Bildvergleich wählt
 * nur die Kandidaten aus und entscheidet bei Gleichstand.
 */
export function combinedScore(embedding: number, fine: number, weight = EMBEDDING_WEIGHT) {
  return fine + weight * embedding;
}

/** Gewicht des Bildvergleichs in der Gesamtwertung (nur zum Entscheiden bei Gleichstand) */
export const EMBEDDING_WEIGHT = 0.01;
