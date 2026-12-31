"use client";

import { findCard, frameRect, toGray, type CardFinding } from "@/lib/scan-detect";

/** Höhe des Graustufenbilds für den Feinvergleich (wie im Selbsttest des Kartenkatalogs) */
export const GRAY_HEIGHT = 240;

/** Graustufenbild eines Kartenausschnitts für den Feinvergleich (src/lib/card-match.ts) */
export function grayForMatch(src: HTMLCanvasElement): { data: Uint8Array; width: number; height: number } {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round((src.width * GRAY_HEIGHT) / src.height));
  c.height = GRAY_HEIGHT;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high";
  g.drawImage(src, 0, 0, c.width, c.height);
  const data = new Uint8Array(toGray(g.getImageData(0, 0, c.width, c.height).data));
  const out = { data, width: c.width, height: c.height };
  c.width = 0;
  c.height = 0;
  return out;
}

/** Graustufenbild an eine Anfrage hängen (Felder gray, gw, gh; mit Vorsatz „alt“ für den zweiten Ausschnitt) */
export function appendGray(fd: FormData, gray: { data: Uint8Array; width: number; height: number } | null, prefix: "" | "alt" = "") {
  if (!gray) return;
  fd.set(`${prefix}gray`, new Blob([gray.data as BlobPart], { type: "application/octet-stream" }), "grau.bin");
  fd.set(`${prefix}gw`, String(gray.width));
  fd.set(`${prefix}gh`, String(gray.height));
}

/** Höhe des kleinen Bildes für die Kartenumriss-Suche (findCard) */
const FIND_HEIGHT = 120;

/**
 * Liegt im Ausschnitt (x, y, w, h) des Kamerabilds eine Karte? Rechteck im Kartenformat, siehe findCard.
 * minHeight: Mindesthöhe der Karte als Anteil der Ausschnittshöhe (Standard siehe findCard).
 */
export function findCardIn(src: CanvasImageSource, x: number, y: number, w: number, h: number, minHeight?: number): CardFinding {
  const c = document.createElement("canvas");
  c.height = FIND_HEIGHT;
  c.width = Math.max(20, Math.round((w * FIND_HEIGHT) / h));
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
  const gray = toGray(g.getImageData(0, 0, c.width, c.height).data);
  const out = findCard(gray, c.width, c.height, minHeight);
  c.width = 0;
  c.height = 0;
  return out;
}

/** Längste Seite des Kartenfotos und Breite der Nahaufnahme vom unteren Rand */
const CARD_MAX = 1600;
const EDGE_MAX_W = 1600;
/** Unterer Teil der Karte, in dem Kürzel und Nummer stehen */
const EDGE_FROM = 0.78;

/** Zeichenflächen leeren (gibt den Speicher sofort frei) */
function release(...cs: HTMLCanvasElement[]) {
  for (const c of cs) {
    c.width = 0;
    c.height = 0;
  }
}

function cut(src: CanvasImageSource, x: number, y: number, w: number, h: number, scale: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
  return c;
}

/**
 * Eine Aufnahme aus dem Kamerabild: Im Rahmen-Ausschnitt (x, y, w, h) den Kartenumriss suchen und
 * direkt aus dem Kamerabild in voller Auflösung ausschneiden – die Karte (für Bildvergleich und KI)
 * und ihren unteren Rand (Kürzel und Nummer). Ohne Umriss: der ganze Ausschnitt (oder der Ersatz-Ausschnitt
 * options.fallback, z. B. nur der Rahmen, wenn um ihn herum großzügig gesucht wurde) und dessen unterer Teil.
 */
export function cardShot(
  src: CanvasImageSource,
  x: number,
  y: number,
  w: number,
  h: number,
  sizes = { card: CARD_MAX, edge: EDGE_MAX_W },
  options: { fallback?: { x: number; y: number; w: number; h: number }; minHeight?: number } = {},
) {
  const f = findCardIn(src, x, y, w, h, options.minHeight);
  const box = f.found && f.box ? f.box : null;
  const rest = options.fallback ?? { x, y, w, h };
  const cx = box ? x + box.left * w : rest.x;
  const cy = box ? y + box.top * h : rest.y;
  const cw = box ? (box.right - box.left) * w : rest.w;
  const ch = box ? (box.bottom - box.top) * h : rest.h;
  const card = cut(src, cx, cy, cw, ch, Math.min(1, sizes.card / Math.max(cw, ch)));
  const edgeTop = cy + ch * (box ? EDGE_FROM : 0.72);
  const edge = cut(src, cx, edgeTop, cw, cy + ch - edgeTop, Math.min(1, sizes.edge / cw));
  return { card, edge, found: Boolean(box) };
}

/** Anteil des Fotos, den die Bildmitte als Ersatz einnimmt (Kartenformat, wie der Rahmen im Scanner) */
export const MIDDLE_SHARE = 0.8;

/**
 * Foto aus der Kamera-App (oder Galerie): Kartenumriss im ganzen Foto suchen und ausschneiden, wie cardShot.
 * Ohne Umriss im ganzen Foto: noch einmal nur in der Bildmitte suchen (dort hält man die Karte); wird auch dort
 * nichts gefunden, die Bildmitte im Kartenformat nehmen statt des ganzen Fotos – so sind Nachbarkarten im Binder
 * (Name der Karte darunter, Rand der Karte daneben) großteils draußen. Nicht lesbar: null.
 * whole: zusätzlich das ganze Foto verkleinert (für die Auswertung im Scanner-Test).
 */
export async function cardFromFile(file: File, card: number, edge: number, options: { whole?: number } = {}) {
  let src: ImageBitmap | HTMLImageElement;
  try {
    src = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    try {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.src = url;
      await img.decode();
      URL.revokeObjectURL(url);
      src = img;
    } catch {
      return null;
    }
  }
  const w = "naturalWidth" in src ? src.naturalWidth : src.width;
  const h = "naturalHeight" in src ? src.naturalHeight : src.height;
  if (!w || !h) return null;
  let shot = cardShot(src, 0, 0, w, h, { card, edge });
  if (!shot.found) {
    release(shot.card, shot.edge);
    const m = frameRect(w, h, MIDDLE_SHARE);
    shot = cardShot(src, m.x, m.y, m.w, m.h, { card, edge });
  }
  const whole = options.whole ? cut(src, 0, 0, w, h, Math.min(1, options.whole / Math.max(w, h))) : null;
  if ("close" in src) src.close();
  return { ...shot, whole };
}
