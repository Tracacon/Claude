// jsQR (Ausweich-Erkennung für iPhone/Safari) liest den QR-Code, den die Team-Seite für eine Station erzeugt.
import QRCode from "qrcode";
import jsQR from "jsqr";
import { describe, expect, it } from "vitest";
import { stationCodeFromQr } from "@/lib/stations-shared";

describe("Stations-QR im Kamerabild", () => {
  it("wird gelesen und als eigene Station erkannt", () => {
    const url = "https://app.example.test/qr/a1b2c3d4e5f6";
    const qr = QRCode.create(url, { errorCorrectionLevel: "M" });
    const n = qr.modules.size, px = 6, margin = 4, size = (n + margin * 2) * px;
    const data = new Uint8ClampedArray(size * size * 4).fill(255);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (!qr.modules.get(y, x)) continue;
      for (let dy = 0; dy < px; dy++) for (let dx = 0; dx < px; dx++) {
        const i = (((y + margin) * px + dy) * size + (x + margin) * px + dx) * 4;
        data[i] = data[i + 1] = data[i + 2] = 0;
      }
    }
    const read = jsQR(data, size, size, { inversionAttempts: "dontInvert" });
    expect(read?.data).toBe(url);
    expect(stationCodeFromQr(read!.data, "app.example.test")).toBe("a1b2c3d4e5f6");
  });
});
