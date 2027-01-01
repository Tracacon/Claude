"use client";

import { useEffect, useRef, type RefObject } from "react";
import { slabFromQr, type Slab } from "@/lib/slab";
import { stationCodeFromQr } from "@/lib/stations-shared";

/** Alle so viele ms ein Bild nach QR-Codes absuchen (neben der Kartenerkennung, daher selten und klein) */
const QR_TICK_MS = 700;
/** Breite des verkleinerten Bilds für die QR-Suche */
const QR_WIDTH = 640;

export type Detector = (c: HTMLCanvasElement) => Promise<string[]>;

type BarcodeDetectorLike = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type BarcodeDetectorCtor = {
  new (opts: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
};

/** Eingebaute QR-Erkennung des Browsers (Android/Chrome), sonst jsQR (iPhone/Safari, Firefox) */
export async function makeQrDetector(): Promise<Detector> {
  const Native = (globalThis as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  if (Native) {
    try {
      const formats = (await Native.getSupportedFormats?.()) ?? ["qr_code"];
      if (formats.includes("qr_code")) {
        const d = new Native({ formats: ["qr_code"] });
        return async (c) => (await d.detect(c)).map((x) => x.rawValue);
      }
    } catch {
      // weiter mit jsQR
    }
  }
  const jsQR = (await import("jsqr")).default;
  return async (c) => {
    const g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return [];
    const img = g.getImageData(0, 0, c.width, c.height);
    const r = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
    return r ? [r.data] : [];
  };
}

let shared: Promise<Detector> | null = null;

/**
 * QR-Code von der Rückseite eines Slabs im ganzen Bild (PSA, CGC). sizes: längste Seite der verkleinerten Bilder, die
 * nacheinander probiert werden (gemessen: 640 und 800 lesen zusammen am meisten, siehe docs/SCANNER.md). Nichts gefunden → null.
 */
export async function slabQrIn(src: CanvasImageSource, width: number, height: number, sizes: number[]): Promise<Slab | null> {
  const canvas = document.createElement("canvas");
  try {
    const detect = await (shared ??= makeQrDetector());
    for (const size of sizes) {
      const scale = Math.min(1, size / Math.max(width, height));
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const g = canvas.getContext("2d", { willReadFrequently: true });
      if (!g) return null;
      g.imageSmoothingQuality = "high";
      g.drawImage(src, 0, 0, canvas.width, canvas.height);
      for (const content of await detect(canvas)) {
        const slab = slabFromQr(content);
        if (slab) return slab;
      }
    }
  } catch {
    // Ohne QR-Code geht es mit der normalen Erkennung weiter
    shared = null;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
  return null;
}

/** Wie slabQrIn, für ein Foto aus der Kamera-App */
export async function slabQrInFile(file: File): Promise<Slab | null> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!bitmap) return null;
  try {
    return await slabQrIn(bitmap, bitmap.width, bitmap.height, [640, 800]);
  } finally {
    bitmap.close();
  }
}

/**
 * Sucht im laufenden Kamerabild nach QR-Codes von Messe-Stationen dieser App.
 * Nur eigene Stations-Links lösen aus (siehe stationCodeFromQr); alle anderen QR-Codes werden ignoriert.
 * onSlab (nur Preis-Check): zusätzlich QR-Codes auf der Rückseite von Slabs (siehe slabFromQr).
 */
export function useStationQr({ video, active, busy, onStation, onSlab }: {
  video: RefObject<HTMLVideoElement | null>;
  active: boolean;
  /** Gerade wird eine Karte verarbeitet: dann nicht wegspringen */
  busy: () => boolean;
  onStation: (code: string) => void;
  /** false = nicht verwendet (z. B. noch dieselbe Rückseite im Bild), dann weitersuchen */
  onSlab?: (slab: Slab) => boolean;
}) {
  const handler = useRef(onStation);
  const slabHandler = useRef(onSlab);
  const isBusy = useRef(busy);
  useEffect(() => {
    handler.current = onStation;
    slabHandler.current = onSlab;
    isBusy.current = busy;
  });

  useEffect(() => {
    if (!active) return;
    let stop = false;
    let running = false;
    let detector: Detector | null = null;
    const canvas = document.createElement("canvas");
    const id = window.setInterval(async () => {
      const v = video.current;
      if (stop || running || !v || v.readyState < 2 || !v.videoWidth || isBusy.current()) return;
      running = true;
      try {
        detector ??= await makeQrDetector();
        const scale = Math.min(1, QR_WIDTH / v.videoWidth);
        canvas.width = Math.round(v.videoWidth * scale);
        canvas.height = Math.round(v.videoHeight * scale);
        canvas.getContext("2d", { willReadFrequently: true })?.drawImage(v, 0, 0, canvas.width, canvas.height);
        for (const text of await detector(canvas)) {
          const code = stationCodeFromQr(text, window.location.host);
          if (code && !stop) {
            stop = true;
            handler.current(code);
            break;
          }
          const slab = slabHandler.current ? slabFromQr(text) : null;
          // Inzwischen läuft eine Aufnahme: Die sucht selbst nach dem QR-Code
          if (slab && !stop && !isBusy.current()) {
            if (!slabHandler.current?.(slab)) continue;
            stop = true;
            break;
          }
        }
      } catch {
        // Ein Bild ohne Erfolg ist kein Fehler; beim nächsten Takt erneut versuchen
      } finally {
        running = false;
      }
    }, QR_TICK_MS);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [active, video]);
}
