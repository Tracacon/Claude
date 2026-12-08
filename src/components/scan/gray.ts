"use client";

import { findCard, toGray, type CardFinding } from "@/lib/scan-detect";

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

/** Graustufenbild an eine Anfrage hängen (Felder gray, gw, gh) */
export function appendGray(fd: FormData, gray: { data: Uint8Array; width: number; height: number } | null) {
  if (!gray) return;
  fd.set("gray", new Blob([gray.data as BlobPart], { type: "application/octet-stream" }), "grau.bin");
  fd.set("gw", String(gray.width));
  fd.set("gh", String(gray.height));
}

/** Höhe des kleinen Bildes für die Kartenumriss-Suche (findCard) */
const FIND_HEIGHT = 120;

/** Liegt im Ausschnitt (x, y, w, h) des Kamerabilds eine Karte? Rechteck im Kartenformat, siehe findCard */
export function findCardIn(src: CanvasImageSource, x: number, y: number, w: number, h: number): CardFinding {
  const c = document.createElement("canvas");
  c.height = FIND_HEIGHT;
  c.width = Math.max(20, Math.round((w * FIND_HEIGHT) / h));
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
  const gray = toGray(g.getImageData(0, 0, c.width, c.height).data);
  const out = findCard(gray, c.width, c.height);
  c.width = 0;
  c.height = 0;
  return out;
}
