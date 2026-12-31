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
  for (let i = 0, j = 0; i < rgba.length; i += 4, j++)
    out[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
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
 * Leeres Fach einer Binder-Seite? rgba: Ausschnitt des Fachs (w × h). Nur die Mitte zählt, damit Nähte und Nachbarkarten
 * nicht stören; Flächen werden gemittelt, damit die geprägten Punkte der Folie verschwinden.
 * Leer heißt: fast einfarbig, oder dunkel mit höchstens schwachen Spiegelungen. Gemessen am 31.12.2026 mit 9 echten
 * Seiten (siehe docs/SCANNER.md): leere Fächer Streuung bis 16 und Helligkeit bis 105, Karten ab 15 bzw. 107, nie beides klein.
 */
export function emptyPocket(rgba: Uint8ClampedArray, w: number, h: number): boolean {
  const x0 = Math.round(w * 0.12), y0 = Math.round(h * 0.1);
  const iw = w - 2 * x0, ih = h - 2 * y0;
  const sum = new Float64Array(SIG_W * SIG_H), count = new Float64Array(SIG_W * SIG_H);
  for (let y = 0; y < ih; y++) {
    for (let x = 0; x < iw; x++) {
      const at = ((y0 + y) * w + x0 + x) * 4;
      const cell = Math.floor((y * SIG_H) / ih) * SIG_W + Math.floor((x * SIG_W) / iw);
      sum[cell] += 0.3 * rgba[at] + 0.59 * rgba[at + 1] + 0.11 * rgba[at + 2];
      count[cell]++;
    }
  }
  const v = Array.from(sum, (s, i) => s / Math.max(1, count[i])).sort((a, b) => a - b);
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  const spread = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length);
  const bright = v[Math.floor(v.length * 0.9)];
  return spread < 11.5 || (spread < 17.5 && bright < 108);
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
      const lap =
        4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w];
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
/** Mindeststärke einer Kante (Sobel, entspricht etwa einem Helligkeitssprung von 12 Stufen) */
const EDGE_MIN = 48;
/** Erlaubte Schräglage der Karte (Steigung, etwa ±6°) */
const SLOPES = [-0.1, -0.075, -0.05, -0.025, 0, 0.025, 0.05, 0.075, 0.1];
/** Karte in der Hand: etwas schräger erlaubt (etwa ±11°). Gerade zuerst: bei gleich guter Deckung gewinnt die geradere Linie */
const SLOPES_HAND = [0, -0.025, 0.025, -0.05, 0.05, -0.075, 0.075, -0.1, 0.1, -0.125, 0.125, -0.15, 0.15, -0.175, 0.175, -0.2, 0.2];
/** Karte in der Hand: eine Kante darf zum Teil verdeckt sein (Daumen), muss aber zu diesem Anteil zu sehen sein */
const EDGE_COVER_PARTIAL = 0.4;
/** Erlaubte Abweichung vom Seitenverhältnis einer Karte */
const RATIO_TOLERANCE = 0.1;
/** So viele mögliche Linien je Seite werden kombiniert */
const LINES_PER_SIDE = 6;
/** Mindestgröße der Karte: Anteil an der Höhe des Ausschnitts (Karte darf deutlich kleiner sein als der Rahmen) */
const MIN_CARD_HEIGHT = 0.35;

/**
 * Sucht im Ausschnitt des Kartenrahmens (Rahmen plus etwas Rand, kleines Graustufenbild, etwa 120 Punkte hoch)
 * nach vier geraden Kanten, die zusammen genau eine Karte bilden.
 *
 * Je Seite werden mehrere mögliche Linien gesammelt (Kartenkante, aber auch Kanten von Nachbarkarten im
 * Binder oder vom Kasten im Kartenbild). Gewählt wird die Kombination aus vier Linien, die
 * - das Seitenverhältnis einer Karte hat (63 × 88 mm, ±10 %) und mindestens 35 % der Höhe füllt
 *   (man muss nicht nah ran: eine Karte, die nur gut die Hälfte des Rahmens füllt, reicht),
 * - auf ganzer Länge und bis in die Ecken gerade Kanten sind (runde Dinge passen nur in der Mitte),
 * - und davon die am besten sichtbare.
 * Fußboden, Hände, Schuhe oder Muster ergeben keine solche Kombination.
 *
 * Findet diese strenge Suche nichts, folgt eine zweite für Karten, die man in der Hand hält: Der Daumen verdeckt
 * ein Stück einer Kante (eine Kante muss nur zu 40 % zu sehen sein), der Hintergrund ist teils heller, teils
 * dunkler als die Karte (nur die Richtung der Kante zählt) und die Karte darf etwas schräger stehen (±11°).
 */
export function findCard(
  gray: ArrayLike<number>,
  w: number,
  h: number,
  minHeight = MIN_CARD_HEIGHT,
): CardFinding {
  const none: CardFinding = { found: false, box: null, tooSmall: false };
  if (w < 20 || h < 20 || gray.length < w * h) return none;
  // Kante je Punkt: 1/2 = waagrechte Kante (nach unten heller/dunkler), 3/4 = senkrechte (nach rechts heller/dunkler)
  const dir = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx =
        gray[i - w + 1] +
        2 * gray[i + 1] +
        gray[i + w + 1] -
        gray[i - w - 1] -
        2 * gray[i - 1] -
        gray[i + w - 1];
      const gy =
        gray[i + w - 1] +
        2 * gray[i + w] +
        gray[i + w + 1] -
        gray[i - w - 1] -
        2 * gray[i - w] -
        gray[i - w + 1];
      const ax = Math.abs(gx);
      const ay = Math.abs(gy);
      if (ay >= EDGE_MIN && ay > ax) dir[i] = gy > 0 ? 1 : 2;
      else if (ax >= EDGE_MIN && ax > ay) dir[i] = gx > 0 ? 3 : 4;
    }
  }
  // d = 5: waagrechte Kante egal welcher Richtung, d = 6: senkrechte (für Karten in der Hand)
  const at = (x: number, y: number, d: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    const v = dir[y * w + x];
    return d === 5 ? v === 1 || v === 2 : d === 6 ? v === 3 || v === 4 : v === d;
  };
  // Lage einer Linie = Lage in der Bildmitte; so bleibt es dieselbe Linie, egal welches Stück geprüft wird
  const xc = w / 2;
  const yc = h / 2;
  /** Anteil einer (leicht schrägen) waagrechten Linie zwischen a und b, der auf einer Kante liegt */
  const coverH = (
    y0: number,
    slope: number,
    a: number,
    b: number,
    d: number,
  ) => {
    let n = 0;
    for (let x = a; x < b; x++) {
      const y = Math.round(y0 + slope * (x - xc));
      if (at(x, y, d) || at(x, y - 1, d) || at(x, y + 1, d)) n++;
    }
    return n / Math.max(1, b - a);
  };
  const coverV = (
    x0: number,
    slope: number,
    a: number,
    b: number,
    d: number,
  ) => {
    let n = 0;
    for (let y = a; y < b; y++) {
      const x = Math.round(x0 + slope * (y - yc));
      if (at(x, y, d) || at(x - 1, y, d) || at(x + 1, y, d)) n++;
    }
    return n / Math.max(1, b - a);
  };
  /** d: Art der Kante (siehe dir), damit nur Kanten mit passendem Hell-Dunkel-Wechsel zusammenpassen */
  type Line = { pos: number; slope: number; score: number; d: number };
  /** Die stärksten Linien eines Suchbereichs (je Lage die beste Schräglage, nur örtliche Spitzen) */
  const lines = (
    from: number,
    to: number,
    d: number,
    cover: (p: number, s: number, d: number) => number,
    slopes: number[],
  ): Line[] => {
    const all: Line[] = [];
    for (let p = from; p <= to; p++) {
      let best: Line = { pos: p, slope: 0, score: 0, d };
      for (const sl of slopes) {
        const c = cover(p, sl, d);
        if (c > best.score) best = { pos: p, slope: sl, score: c, d };
      }
      all.push(best);
    }
    const peaks = all.filter(
      (l, i) =>
        l.score >= 0.35 &&
        (i === 0 || l.score >= all[i - 1].score) &&
        (i === all.length - 1 || l.score > all[i + 1].score),
    );
    return peaks.sort((a, b) => b.score - a.score).slice(0, LINES_PER_SIDE);
  };
  const r = (a: number, n: number) => Math.round(a * n);
  // Vorauswahl der Linien im mittleren Streifen (40 % der Breite/Höhe; eine Karte liegt ungefähr mittig im Rahmen)
  const hLine = (y: number, sl: number, d: number) =>
    coverH(y, sl, r(0.3, w), r(0.7, w), d);
  const vLine = (x: number, sl: number, d: number) =>
    coverV(x, sl, r(0.3, h), r(0.7, h), d);
  /** Ist die Linie auf ganzer Länge (und an beiden Enden) zu sehen? 0–1 */
  const fullH = (l: Line, a: number, b: number) => {
    const third = Math.max(2, Math.round((b - a) / 3));
    return Math.min(
      coverH(l.pos, l.slope, a, b, l.d),
      Math.min(
        coverH(l.pos, l.slope, a, a + third, l.d),
        coverH(l.pos, l.slope, b - third, b, l.d),
      ) / 0.85,
    );
  };
  const fullV = (l: Line, a: number, b: number) => {
    const third = Math.max(2, Math.round((b - a) / 3));
    return Math.min(
      coverV(l.pos, l.slope, a, b, l.d),
      Math.min(
        coverV(l.pos, l.slope, a, a + third, l.d),
        coverV(l.pos, l.slope, b - third, b, l.d),
      ) / 0.85,
    );
  };
  /** Läuft die Linie über die Ecken (a, b) hinaus weiter? Je 3–20 % der Kartenlänge außerhalb, soweit im Bild */
  const continues = (
    l: Line,
    a: number,
    b: number,
    len: number,
    cover: (p: number, s: number, a: number, b: number, d: number) => number,
    max: number,
  ) => {
    const near = Math.round(len * 0.03);
    const far = Math.round(len * 0.2);
    const before = a - near - Math.max(0, a - far) >= 3 ? cover(l.pos, l.slope, Math.max(0, a - far), a - near, l.d) : 0;
    const after = Math.min(max, b + far) - (b + near) >= 3 ? cover(l.pos, l.slope, b + near, Math.min(max, b + far), l.d) : 0;
    return Math.max(before, after) >= 0.6;
  };
  let best = null as { score: number; box: CardFinding["box"] } | null;
  /**
   * Beste Kombination aus je einer Linie oben, unten, links, rechts (d: Art der Kante je Seite).
   * partial: eine Seite darf zum Teil verdeckt sein (Karte in der Hand).
   */
  const search = (
    d: { top: number; bottom: number; left: number; right: number },
    slopes: number[],
    partial: boolean,
  ) => {
    const tops = lines(r(0.01, h), r(0.5, h), d.top, hLine, slopes);
    const bottoms = lines(r(0.5, h), r(0.99, h), d.bottom, hLine, slopes);
    const lefts = lines(r(0.01, w), r(0.5, w), d.left, vLine, slopes);
    const rights = lines(r(0.5, w), r(0.99, w), d.right, vLine, slopes);
    for (const t of tops) {
      for (const b of bottoms) {
        const ch = b.pos - t.pos;
        if (ch < h * minHeight) continue;
        for (const l of lefts) {
          for (const rt of rights) {
            const cw = rt.pos - l.pos;
            const ratio = cw / ch;
            if (Math.abs(ratio / CARD_RATIO - 1) > RATIO_TOLERANCE) continue;
            // Ecken sind abgerundet: 12 % an jedem Ende auslassen
            const px = Math.round(cw * 0.12);
            const py = Math.round(ch * 0.12);
            const sides = [
              fullH(t, l.pos + px, rt.pos - px),
              fullH(b, l.pos + px, rt.pos - px),
              fullV(l, t.pos + py, b.pos - py),
              fullV(rt, t.pos + py, b.pos - py),
            ];
            const weak = sides.filter((c) => c < EDGE_COVER).length;
            if (weak > (partial ? 1 : 0)) continue;
            if (weak === 1) {
              // Die verdeckte Seite muss insgesamt noch gut zu sehen sein (nur ein Daumen breit fehlt)
              const i = sides.findIndex((c) => c < EDGE_COVER);
              const seen = [
                coverH(t.pos, t.slope, l.pos + px, rt.pos - px, t.d),
                coverH(b.pos, b.slope, l.pos + px, rt.pos - px, b.d),
                coverV(l.pos, l.slope, t.pos + py, b.pos - py, l.d),
                coverV(rt.pos, rt.slope, t.pos + py, b.pos - py, rt.d),
              ][i];
              if (seen < EDGE_COVER_PARTIAL) continue;
              sides[i] = seen;
            }
            // Karte in der Hand: Die Kanten enden an den Ecken. Laufen sie darüber hinaus weiter, sind es Fugen
            // von Fliesen, Regalbretter oder Ähnliches – keine Karte.
            if (partial && [t, b].some((line) => continues(line, l.pos, rt.pos, cw, coverH, w)))
              continue;
            if (partial && [l, rt].some((line) => continues(line, t.pos, b.pos, ch, coverV, h)))
              continue;
            // Bei gleich guten Kanten gewinnt die größere Kombination (die ganze Karte, nicht ein Kasten darin)
            const score =
              sides.reduce((a, c) => a + c, 0) -
              Math.abs(ratio / CARD_RATIO - 1) +
              0.3 * (ch / h);
            if (!best || score > best.score)
              best = {
                score,
                box: {
                  top: t.pos / h,
                  bottom: b.pos / h,
                  left: l.pos / w,
                  right: rt.pos / w,
                },
              };
          }
        }
      }
    }
  };
  // Karte heller als der Untergrund (heller Rand auf dunklem Binder/Tisch) oder dunkler (dunkle Karte auf hellem Tisch):
  // An allen vier Kanten wird es nach innen heller – bzw. überall dunkler. Nachbarkarten und Kästen im Bild passen nicht dazu.
  search({ top: 1, bottom: 2, left: 3, right: 4 }, SLOPES, false);
  search({ top: 2, bottom: 1, left: 4, right: 3 }, SLOPES, false);
  // Nichts gefunden: Karte in der Hand (Daumen auf einer Kante, Hintergrund gemischt, etwas schräger)
  if (!best) {
    search({ top: 1, bottom: 2, left: 3, right: 4 }, SLOPES_HAND, true);
    search({ top: 2, bottom: 1, left: 4, right: 3 }, SLOPES_HAND, true);
  }
  return best ? { found: true, box: best.box, tooSmall: false } : none;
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
  /**
   * Bewegung von einem Bild zum nächsten, ab der die Karte gewechselt wird (Hand oder Rutsche bewegt sich schnell).
   * Erst danach zählt ein anderes Bild als neue Karte – so wird eine Karte, die man in der Hand hält und die dabei
   * langsam etwas verrutscht, nicht doppelt gescannt.
   */
  swap: number;
};

export const DEFAULT_DETECTOR: DetectorOptions = {
  // Etwa 1,5 % Verschiebung je Bild: Eine Karte in der Hand zittert immer etwas (früher 5, das schaffte man nur mit Halter)
  still: 8,
  stillFrames: 3,
  change: 16,
  minContrast: 14,
  swap: 20,
};

export type DetectorState = {
  previous: Signature | null;
  stillCount: number;
  /** Bild der zuletzt gescannten Karte */
  lastScanned: Signature | null;
  /** Seit dem letzten Scan hat sich das Bild deutlich verändert (Karte raus, nächste rein) */
  changed: boolean;
  /** Seit dem letzten Scan gab es eine schnelle Bewegung (Kartenwechsel) */
  moved: boolean;
  /** Bilder, auf denen keine Karte zu erkennen war (z. B. leere Kartenrutsche) */
  blanks: Signature[];
};

export const initialDetector = (): DetectorState => ({
  previous: null,
  stillCount: 0,
  lastScanned: null,
  changed: true,
  moved: true,
  blanks: [],
});

/**
 * Ein neues Bild prüfen. Gibt zurück, ob jetzt fotografiert werden soll, und den neuen Zustand.
 * Regeln: Bild ruhig + genug Kontrast + seit dem letzten Scan gewechselt (schnelle Bewegung, danach deutlich anderes Bild)
 * + nicht wie ein leeres Bild.
 */
export function detect(
  state: DetectorState,
  sig: Signature,
  o: DetectorOptions = DEFAULT_DETECTOR,
): { capture: boolean; state: DetectorState } {
  const motion = state.previous ? difference(state.previous, sig) : 255;
  const stillCount = motion < o.still ? state.stillCount + 1 : 0;
  const moved = state.moved || motion >= o.swap;
  const changed =
    state.changed ||
    !state.lastScanned ||
    (moved && difference(state.lastScanned, sig) > o.change);
  const next: DetectorState = { ...state, previous: sig, stillCount, changed, moved };
  const ready =
    stillCount >= o.stillFrames && changed && contrast(sig) >= o.minContrast;
  const blank = state.blanks.some((b) => difference(b, sig) <= o.change);
  if (ready && !blank)
    return {
      capture: true,
      state: { ...next, lastScanned: sig, changed: false, moved: false, stillCount: 0 },
    };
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
export function pocketQuads(
  page: [Point, Point, Point, Point],
  inset = 0.04,
): [Point, Point, Point, Point][] {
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
 * Rand um ein Fach (Anteil je Seite), in dem zusätzlich nach dem Kartenumriss gesucht wird: Sitzen die Ecken nicht genau
 * (z. B. am Rand der Plastikseite), liegt die Karte teils im Nachbarfeld. Eingestellt mit nachgestellten Binder-Seiten.
 */
export const POCKET_SEARCH = 0.15;
/** Mindesthöhe der Karte in diesem Suchbereich (Anteil): sonst könnte ein Kasten im Kartenbild gewinnen */
export const POCKET_MIN_HEIGHT = 0.55;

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
