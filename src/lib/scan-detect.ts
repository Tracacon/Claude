/**
 * Bildprüfung für den Scan-Modus, läuft komplett auf dem Handy (kostenlos):
 * Die Kamera liefert laufend kleine Graustufen-Bilder des Kartenrahmens. Daran erkennen wir,
 * wann eine NEUE Karte RUHIG im Rahmen liegt – erst dann geht genau ein Foto an die Bilderkennung.
 *
 * Außerdem: Entzerren einer schräg fotografierten Binder-Seite und Aufteilen in 3 × 3 Fächer.
 */

/** Kleines Graustufenbild (Werte 0–255) */
export type Signature = Uint8ClampedArray;

/** Seitenverhältnis einer Karte (63 × 88 mm) */
export const CARD_RATIO = 63 / 88;
/** Größe der kleinen Vergleichsbilder */
export const SIG_W = 24;
export const SIG_H = 34;

/** RGBA-Pixel in Graustufen umrechnen */
export function toGray(rgba: Uint8ClampedArray | number[]): Signature {
  const out = new Uint8ClampedArray(rgba.length / 4);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j++) out[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
  return out;
}

/** Mittlerer Unterschied zweier Bilder (0 = gleich, 255 = völlig anders). Die Helligkeit wird ausgeglichen. */
export function difference(a: Signature, b: Signature): number {
  if (a.length !== b.length || a.length === 0) return 255;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < a.length; i++) {
    ma += a[i];
    mb += b[i];
  }
  const shift = (mb - ma) / a.length;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] + shift - b[i]);
  return sum / a.length;
}

/** Wie viel „Bild“ ist drin? Eine leere, einfarbige Fläche hat kaum Unterschiede. */
export function contrast(a: Signature): number {
  if (a.length === 0) return 0;
  let mean = 0;
  for (const v of a) mean += v;
  mean /= a.length;
  let dev = 0;
  for (const v of a) dev += Math.abs(v - mean);
  return dev / a.length;
}

/**
 * Schärfe eines Graustufenbilds (w × h): Wie stark springen benachbarte Bildpunkte?
 * Unscharfe oder verwackelte Bilder haben weiche Übergänge und ergeben kleine Werte.
 * Nur zum Vergleich mehrerer Bilder desselben Ausschnitts gedacht.
 */
export function sharpness(gray: Signature, w: number, h: number): number {
  if (w < 3 || h < 3 || gray.length < w * h) return 0;
  let sum = 0;
  let sum2 = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w];
      sum += lap;
      sum2 += lap * lap;
      n++;
    }
  }
  const mean = sum / n;
  return sum2 / n - mean * mean;
}

// --- Liegt überhaupt eine Karte im Rahmen? -------------------------------------------------

export type CardFinding = {
  /** Ein Umriss im Kartenformat ist zu sehen */
  found: boolean;
  /** Lage der Kartenkanten (Anteile von Breite/Höhe des Bildes) */
  box: { top: number; bottom: number; left: number; right: number } | null;
  /** Karte ist zu klein im Bild (weiter weg als der Rahmen) */
  tooSmall: boolean;
};

/** Mindest-Anteil einer Kartenkante, der als durchgehende Linie zu sehen sein muss */
const EDGE_COVER = 0.5;
/** So viel deutlicher als die üblichen Linien im Suchbereich muss eine Kartenkante sein */
const EDGE_CLEAR = 0.1;
/** Mindeststärke einer Kante (Sobel, entspricht etwa einem Helligkeitssprung von 12 Stufen) */
const EDGE_MIN = 48;
/** Erlaubte Schräglage der Karte (Steigung, etwa ±6°) */
const SLOPES = [-0.1, -0.075, -0.05, -0.025, 0, 0.025, 0.05, 0.075, 0.1];

/**
 * Sucht im Ausschnitt des Kartenrahmens (Rahmen plus etwas Rand, kleines Graustufenbild, etwa 120 Punkte hoch)
 * nach vier geraden Kanten, die ein Rechteck im Kartenformat bilden und den Rahmen ausfüllen.
 * Fußboden, Hände oder Schuhe haben das nicht: Holzmaserung ergibt Linien nur in einer Richtung,
 * Fliesen ein Raster an der falschen Stelle, runde Dinge keine geraden Kanten.
 * So löst der Scanner nur aus, wenn wirklich eine Karte im Rahmen liegt.
 */
export function findCard(gray: ArrayLike<number>, w: number, h: number): CardFinding {
  const none: CardFinding = { found: false, box: null, tooSmall: false };
  if (w < 20 || h < 20 || gray.length < w * h) return none;
  // Kantenrichtung je Punkt: 1 = waagrechte Kante (Helligkeit ändert sich nach oben/unten), 2 = senkrechte
  const dir = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = gray[i - w + 1] + 2 * gray[i + 1] + gray[i + w + 1] - gray[i - w - 1] - 2 * gray[i - 1] - gray[i + w - 1];
      const gy = gray[i + w - 1] + 2 * gray[i + w] + gray[i + w + 1] - gray[i - w - 1] - 2 * gray[i - w] - gray[i - w + 1];
      const ax = Math.abs(gx);
      const ay = Math.abs(gy);
      if (ay >= EDGE_MIN && ay > ax) dir[i] = 1;
      else if (ax >= EDGE_MIN && ax > ay) dir[i] = 2;
    }
  }
  const at = (x: number, y: number, d: number) => x >= 0 && y >= 0 && x < w && y < h && dir[y * w + x] === d;
  /**
   * Anteil einer (leicht schrägen) waagrechten Linie zwischen a und b, der auf einer Kante liegt.
   * y0 ist die Höhe der Linie in der Bildmitte – so bleibt es dieselbe Linie, egal welches Stück geprüft wird.
   */
  const xc = w / 2;
  const yc = h / 2;
  const coverH = (y0: number, slope: number, a: number, b: number) => {
    let n = 0;
    for (let x = a; x < b; x++) {
      const y = Math.round(y0 + slope * (x - xc));
      if (at(x, y, 1) || at(x, y - 1, 1) || at(x, y + 1, 1)) n++;
    }
    return n / Math.max(1, b - a);
  };
  const coverV = (x0: number, slope: number, a: number, b: number) => {
    let n = 0;
    for (let y = a; y < b; y++) {
      const x = Math.round(x0 + slope * (y - yc));
      if (at(x, y, 2) || at(x - 1, y, 2) || at(x + 1, y, 2)) n++;
    }
    return n / Math.max(1, b - a);
  };
  /**
   * Beste Linie in einem Suchbereich (Lage und Schräglage). Gesucht wird vom Rand nach innen:
   * Bei gleich guten Linien gewinnt die äußere – das ist die Kartenkante, nicht ein Kasten im Kartenbild.
   */
  const bestLine = (outer: number, inner: number, cover: (p: number, s: number) => number) => {
    const step = inner >= outer ? 1 : -1;
    const lines: { pos: number; score: number; slope: number }[] = [];
    for (let p = outer; p !== inner + step; p += step) {
      let best = { pos: p, score: 0, slope: 0 };
      for (const sl of SLOPES) {
        const c = cover(p, sl);
        if (c > best.score) best = { pos: p, score: c, slope: sl };
      }
      lines.push(best);
    }
    const max = Math.max(0, ...lines.map((l) => l.score));
    // Die äußerste Linie, die fast so gut ist wie die beste (Kartenkante statt Kasten im Kartenbild)
    const pick = lines.find((l) => l.score >= Math.max(0.3, max * 0.85)) ?? { pos: -1, score: 0, slope: 0 };
    // Wie sehr hebt sich die Linie vom Üblichen im Suchbereich ab? (Teppich, Rauschen: kaum)
    const sorted = lines.map((l) => l.score).sort((a, b) => a - b);
    const typical = sorted[Math.floor(sorted.length / 2)] ?? 0;
    return { ...pick, clear: pick.score - typical };
  };
  const r = (a: number, n: number) => Math.round(a * n);
  // Die Karte füllt den Rahmen: Kanten nahe am Rand des Ausschnitts (Karte 60–100 % der Höhe)
  const lo = 0.01;
  const hi = 0.22;
  const top = bestLine(r(lo, h), r(hi, h), (y, sl) => coverH(y, sl, r(0.3, w), r(0.7, w)));
  const bottom = bestLine(r(1 - lo, h), r(1 - hi, h), (y, sl) => coverH(y, sl, r(0.3, w), r(0.7, w)));
  const left = bestLine(r(lo, w), r(hi, w), (x, sl) => coverV(x, sl, r(0.3, h), r(0.7, h)));
  const right = bestLine(r(1 - lo, w), r(1 - hi, w), (x, sl) => coverV(x, sl, r(0.3, h), r(0.7, h)));
  if ([top, bottom, left, right].some((e) => e.pos < 0)) return none;
  // Jede Kante muss fast über ihre ganze Länge (zwischen den beiden anderen Kanten) zu sehen sein –
  // und sich klar abheben: Parallel daneben (außen und innen) darf kaum Kante sein. Teppich, Rauschen
  // oder Muster haben überall Kanten und fallen so heraus.
  const px = Math.round((right.pos - left.pos) * 0.12);
  const py = Math.round((bottom.pos - top.pos) * 0.12);
  if ([top, bottom, left, right].some((e) => e.clear < EDGE_CLEAR)) return none;
  // Gerade bis in die Ecken: Die Linie muss auch an beiden Enden (je ein Drittel) auf der Kante liegen.
  // Runde Dinge (Schuh, Teller) passen nur in der Mitte an eine Gerade.
  const straightH = (e: { pos: number }) => {
    const b = bestLine(e.pos - 1, e.pos + 1, (y, sl) => coverH(y, sl, left.pos + px, right.pos - px));
    const third = Math.round((right.pos - left.pos - 2 * px) / 3);
    const ends = Math.min(coverH(b.pos, b.slope, left.pos + px, left.pos + px + third), coverH(b.pos, b.slope, right.pos - px - third, right.pos - px));
    return Math.min(b.score, ends / 0.85);
  };
  const straightV = (e: { pos: number }) => {
    const b = bestLine(e.pos - 1, e.pos + 1, (x, sl) => coverV(x, sl, top.pos + py, bottom.pos - py));
    const third = Math.round((bottom.pos - top.pos - 2 * py) / 3);
    const ends = Math.min(coverV(b.pos, b.slope, top.pos + py, top.pos + py + third), coverV(b.pos, b.slope, bottom.pos - py - third, bottom.pos - py));
    return Math.min(b.score, ends / 0.85);
  };
  const full = [straightH(top), straightH(bottom), straightV(left), straightV(right)];
  if (full.some((c) => c < EDGE_COVER)) return none;
  // Kartenkanten enden an den Ecken. Laufen sie über die Ecken hinaus weiter, ist es ein Muster
  // (Fliesenfugen, Regal, Tischkante) und keine Karte.
  const beyondH = (e: { pos: number }) => {
    const b = bestLine(e.pos - 1, e.pos + 1, (y, sl) => coverH(y, sl, left.pos + px, right.pos - px));
    const parts = [
      [1, left.pos - 3],
      [right.pos + 3, w - 1],
    ].filter(([a, z]) => z - a >= 3);
    return Math.max(0, ...parts.map(([a, z]) => coverH(b.pos, b.slope, a, z)));
  };
  const beyondV = (e: { pos: number }) => {
    const b = bestLine(e.pos - 1, e.pos + 1, (x, sl) => coverV(x, sl, top.pos + py, bottom.pos - py));
    const parts = [
      [1, top.pos - 3],
      [bottom.pos + 3, h - 1],
    ].filter(([a, z]) => z - a >= 3);
    return Math.max(0, ...parts.map(([a, z]) => coverV(b.pos, b.slope, a, z)));
  };
  if ([beyondH(top), beyondH(bottom), beyondV(left), beyondV(right)].some((c) => c > 0.6)) return none;
  // Seitenverhältnis einer Karte (63 × 88 mm)
  const ratio = (right.pos - left.pos) / (bottom.pos - top.pos);
  if (ratio < CARD_RATIO * 0.86 || ratio > CARD_RATIO * 1.14) return none;
  const box = { top: top.pos / h, bottom: bottom.pos / h, left: left.pos / w, right: right.pos / w };
  return { found: true, box, tooSmall: false };
}

export type DetectorOptions = {
  /** Unterschied zum vorigen Bild, unter dem das Bild als ruhig gilt */
  still: number;
  /** So viele ruhige Bilder hintereinander, dann wird fotografiert */
  stillFrames: number;
  /** Unterschied zur zuletzt gescannten Karte, ab dem es eine neue Karte ist */
  change: number;
  /** Mindestkontrast: darunter ist nichts im Rahmen */
  minContrast: number;
};

export const DEFAULT_DETECTOR: DetectorOptions = { still: 5, stillFrames: 3, change: 16, minContrast: 14 };

export type DetectorState = {
  previous: Signature | null;
  stillCount: number;
  /** Bild der zuletzt gescannten Karte */
  lastScanned: Signature | null;
  /** Seit dem letzten Scan hat sich das Bild deutlich verändert (Karte raus, nächste rein) */
  changed: boolean;
  /** Bilder, auf denen keine Karte zu erkennen war (z. B. leere Kartenrutsche) */
  blanks: Signature[];
};

export const initialDetector = (): DetectorState => ({ previous: null, stillCount: 0, lastScanned: null, changed: true, blanks: [] });

/**
 * Ein neues Bild prüfen. Gibt zurück, ob jetzt fotografiert werden soll, und den neuen Zustand.
 * Regeln: Bild ruhig + genug Kontrast + seit dem letzten Scan deutlich verändert + nicht wie ein leeres Bild.
 */
export function detect(state: DetectorState, sig: Signature, o: DetectorOptions = DEFAULT_DETECTOR): { capture: boolean; state: DetectorState } {
  const motion = state.previous ? difference(state.previous, sig) : 255;
  const stillCount = motion < o.still ? state.stillCount + 1 : 0;
  const changed = state.changed || !state.lastScanned || difference(state.lastScanned, sig) > o.change;
  const next: DetectorState = { ...state, previous: sig, stillCount, changed };
  const ready = stillCount >= o.stillFrames && changed && contrast(sig) >= o.minContrast;
  const blank = state.blanks.some((b) => difference(b, sig) <= o.change);
  if (ready && !blank) return { capture: true, state: { ...next, lastScanned: sig, changed: false, stillCount: 0 } };
  return { capture: false, state: next };
}

/** Nach einem Scan ohne erkennbare Karte: dieses Bild künftig überspringen */
export function markBlank(state: DetectorState, sig: Signature): DetectorState {
  return { ...state, blanks: [...state.blanks.slice(-4), sig] };
}

/** Bereich des Kartenrahmens im Kamerabild (mittig, Kartenformat, 80 % der kleineren Seite) */
export function frameRect(width: number, height: number, share = 0.8) {
  let h = height * share;
  let w = h * CARD_RATIO;
  if (w > width * share) {
    w = width * share;
    h = w / CARD_RATIO;
  }
  return { x: (width - w) / 2, y: (height - h) / 2, w, h };
}

// --- Binder-Seite: Entzerren und in 3 × 3 Fächer teilen ---------------------------------

export type Point = { x: number; y: number };

/**
 * Abbildung vom Einheitsquadrat (0..1 × 0..1) auf ein Viereck (oben links, oben rechts, unten rechts, unten links).
 * Gibt eine Funktion zurück, die (u, v) in Bildkoordinaten umrechnet.
 */
export function quadMapper(q: [Point, Point, Point, Point]) {
  const [p0, p1, p2, p3] = q;
  const dx1 = p1.x - p2.x;
  const dx2 = p3.x - p2.x;
  const dy1 = p1.y - p2.y;
  const dy2 = p3.y - p2.y;
  const sx = p0.x - p1.x + p2.x - p3.x;
  const sy = p0.y - p1.y + p2.y - p3.y;
  let g = 0;
  let h = 0;
  const det = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) {
    g = (sx * dy2 - dx2 * sy) / det;
    h = (dx1 * sy - sx * dy1) / det;
  }
  const a = p1.x - p0.x + g * p1.x;
  const b = p3.x - p0.x + h * p3.x;
  const c = p0.x;
  const d = p1.y - p0.y + g * p1.y;
  const e = p3.y - p0.y + h * p3.y;
  const f = p0.y;
  return (u: number, v: number): Point => {
    const w = g * u + h * v + 1;
    return { x: (a * u + b * v + c) / w, y: (d * u + e * v + f) / w };
  };
}

/** Die 9 Fächer einer Seite (Zeile für Zeile), je als Viereck im Foto, mit etwas Rand nach innen */
export function pocketQuads(page: [Point, Point, Point, Point], inset = 0.04): [Point, Point, Point, Point][] {
  const map = quadMapper(page);
  const cells: [Point, Point, Point, Point][] = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const u0 = (col + inset) / 3;
      const u1 = (col + 1 - inset) / 3;
      const v0 = (row + inset) / 3;
      const v1 = (row + 1 - inset) / 3;
      cells.push([map(u0, v0), map(u1, v0), map(u1, v1), map(u0, v1)]);
    }
  }
  return cells;
}

/**
 * Ein Viereck aus einem Bild ausschneiden und gerade ziehen (einfaches Abtasten, reicht für die Erkennung).
 * src: RGBA-Pixel des Fotos. Ergebnis: RGBA-Pixel in der Größe outW × outH.
 */
export function warpQuad(
  src: { data: Uint8ClampedArray; width: number; height: number },
  quad: [Point, Point, Point, Point],
  outW: number,
  outH: number,
): Uint8ClampedArray {
  const map = quadMapper(quad);
  const out = new Uint8ClampedArray(outW * outH * 4);
  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const p = map((x + 0.5) / outW, (y + 0.5) / outH);
      const sx = Math.min(src.width - 1, Math.max(0, Math.round(p.x)));
      const sy = Math.min(src.height - 1, Math.max(0, Math.round(p.y)));
      const si = (sy * src.width + sx) * 4;
      const oi = (y * outW + x) * 4;
      out[oi] = src.data[si];
      out[oi + 1] = src.data[si + 1];
      out[oi + 2] = src.data[si + 2];
      out[oi + 3] = 255;
    }
  }
  return out;
}
