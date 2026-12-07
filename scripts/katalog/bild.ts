/**
 * Kartenbilder vorbereiten (einheitliche Größe, JPEG) und für den Selbsttest „wie ein Handyfoto“ verfälschen.
 */
import sharp from "sharp";

/** Höhe, auf die alle Kartenbilder gebracht werden (Breite passend zum Kartenformat) */
const HEIGHT = 560;
/** Hintergrund für durchsichtige Ecken mancher Kartenbilder */
const NEUTRAL = "#808080";

/** Kartenbild aus der Quelle einheitlich vorbereiten */
export async function normalizeImage(input: Buffer): Promise<Buffer> {
  return sharp(input).flatten({ background: NEUTRAL }).resize({ height: HEIGHT, fit: "inside", withoutEnlargement: false }).jpeg({ quality: 88 }).toBuffer();
}

export const toDataUri = (jpeg: Buffer) => `data:image/jpeg;base64,${jpeg.toString("base64")}`;

/** Graustufenbild mit der angegebenen Höhe (für Feinbild und Feinvergleich) */
export async function grayOf(image: Buffer, height: number): Promise<{ data: Uint8Array; width: number; height: number }> {
  const { data, info } = await sharp(image).resize({ height, fit: "inside" }).grayscale().raw().toBuffer({ resolveWithObject: true });
  if (info.channels !== 1) throw new Error("Graustufenbild erwartet");
  return { data: new Uint8Array(data.buffer, data.byteOffset, data.length), width: info.width, height: info.height };
}

/** Höhe der Bilder, aus denen Feinbilder (Katalog) und Feinvergleiche (Foto) berechnet werden */
export const CARD_GRAY_HEIGHT = 224;
export const PHOTO_GRAY_HEIGHT = 240;

/** Zufallszahlen, die bei gleichem Startwert immer gleich sind (damit Selbsttests vergleichbar bleiben) */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Distortion = {
  /** Drehung in Grad */
  angle: number;
  /** Rand um die Karte (Anteil der Kartenbreite), wie im Kartenrahmen des Scanners */
  margin: number;
  /** Helligkeit (1 = unverändert) */
  brightness: number;
  saturation: number;
  /** Spiegelung durch Licht: Stelle (0–1) und Stärke (0–1) */
  glare: { x: number; y: number; strength: number };
  /** Unschärfe */
  blur: number;
  /** Hintergrundfarbe (Tisch, Kartenrutsche) */
  background: { r: number; g: number; b: number };
};

/** Zufällige, aber realistische Verfälschung eines Handyfotos */
export function distortion(rand: () => number): Distortion {
  const between = (a: number, b: number) => a + (b - a) * rand();
  const dark = Math.round(between(15, 90));
  return {
    angle: between(-4, 4),
    margin: between(0.03, 0.09),
    brightness: between(0.7, 1.25),
    saturation: between(0.75, 1.2),
    glare: { x: rand(), y: rand(), strength: between(0, 0.55) },
    blur: between(0.4, 1.6),
    background: { r: dark, g: Math.round(dark * between(0.8, 1.2)), b: Math.round(dark * between(0.8, 1.3)) },
  };
}

/** Ein Kartenbild so verändern, wie es aus dem Kartenrahmen des Scanners käme */
export async function distortImage(card: Buffer, d: Distortion): Promise<Buffer> {
  const img = sharp(card);
  const meta = await img.metadata();
  const w = meta.width ?? 400;
  const h = meta.height ?? 560;
  const r = Math.round(Math.max(w, h) * 0.55);
  const glare = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><radialGradient id="g"><stop offset="0" stop-color="#fff" stop-opacity="${d.glare.strength.toFixed(3)}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><circle cx="${Math.round(d.glare.x * w)}" cy="${Math.round(d.glare.y * h)}" r="${r}" fill="url(#g)"/></svg>`,
  );
  const lit = await img
    .composite([{ input: glare, blend: "over" }])
    .modulate({ brightness: d.brightness, saturation: d.saturation })
    .toBuffer();
  const pad = Math.round(w * d.margin);
  // sharp wendet Schritte in fester Reihenfolge an (Verkleinern vor Rand): darum in zwei Durchgängen
  const framed = await sharp(lit)
    .rotate(d.angle, { background: d.background })
    .extend({ top: pad, bottom: pad, left: pad, right: pad, background: d.background })
    .blur(d.blur)
    .toBuffer();
  return sharp(framed).resize({ height: 600, fit: "inside" }).jpeg({ quality: 55 }).toBuffer();
}
