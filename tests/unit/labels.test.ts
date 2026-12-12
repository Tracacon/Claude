// Etiketten: QR-Link erkennen, Formate, Verkaufsliste gruppieren
import jsQR from "jsqr";
import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import { groupSales, LABEL_FORMATS, labelCodeFromQr, type Sale } from "@/lib/labels-shared";

describe("Etiketten-QR", () => {
  it("erkennt nur Etiketten-Links der eigenen App", () => {
    expect(labelCodeFromQr("https://app.example.test/e/a1b2c3d4e5f6", "app.example.test")).toBe("a1b2c3d4e5f6");
    expect(labelCodeFromQr("https://www.app.example.test/de/e/A1B2C3D4E5F6/", "app.example.test")).toBe("a1b2c3d4e5f6");
    expect(labelCodeFromQr("https://boese.example/e/a1b2c3d4e5f6", "app.example.test")).toBeNull();
    expect(labelCodeFromQr("https://app.example.test@boese.example/e/a1b2c3d4e5f6", "app.example.test")).toBeNull();
    expect(labelCodeFromQr("https://app.example.test/qr/a1b2c3d4e5f6", "app.example.test")).toBeNull();
    expect(labelCodeFromQr("https://app.example.test/e/kurz", "app.example.test")).toBeNull();
    expect(labelCodeFromQr("javascript:alert(1)", "app.example.test")).toBeNull();
    expect(labelCodeFromQr("kein link", "app.example.test")).toBeNull();
  });

  it("bleibt klein genug für kleine Etiketten und wird aus dem Bild gelesen", () => {
    const url = "https://app.tracacon.de/e/a1b2c3d4e5f6";
    const qr = QRCode.create(url, { errorCorrectionLevel: "M" });
    // Version 3 = 29 Kästchen: bei 15 mm Kantenlänge noch gut 0,5 mm je Kästchen
    expect(qr.modules.size).toBeLessThanOrEqual(29);
    const n = qr.modules.size, px = 4, margin = 4, size = (n + margin * 2) * px;
    const data = new Uint8ClampedArray(size * size * 4).fill(255);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (!qr.modules.get(y, x)) continue;
      for (let dy = 0; dy < px; dy++) for (let dx = 0; dx < px; dx++) {
        const i = (((y + margin) * px + dy) * size + (x + margin) * px + dx) * 4;
        data[i] = data[i + 1] = data[i + 2] = 0;
      }
    }
    const read = jsQR(data, size, size, { inversionAttempts: "dontInvert" });
    expect(labelCodeFromQr(read!.data, "app.tracacon.de")).toBe("a1b2c3d4e5f6");
  });
});

describe("Etikettenformate", () => {
  it("Bögen passen auf A4", () => {
    for (const f of LABEL_FORMATS) {
      if (f.type !== "sheet") continue;
      expect(f.left + f.cols * f.w).toBeLessThanOrEqual(210);
      expect(f.top + f.rows * f.h).toBeLessThanOrEqual(296.5);
    }
  });
});

describe("Verkaufsliste", () => {
  const sale = (p: Partial<Sale>): Sale => ({
    id: "x", title: "Karte", tcg: "pokemon", kind: "single", outcome: "sold", quantity: 1, list_price_cents: 500, price_cents: 500,
    sold_at: "2027-01-09T10:00:00Z", event_id: null, event: null, listing_exists: true, ...p,
  });
  it("gruppiert nach Messe, sonst nach Tag, und summiert", () => {
    const groups = groupSales(
      [
        sale({ event_id: "e1", event: "New Year Card Show", price_cents: 1500, quantity: 2 }),
        sale({ event_id: "e1", event: "New Year Card Show", price_cents: null, outcome: "traded" }),
        sale({ sold_at: "2027-01-12T10:00:00Z", price_cents: 250 }),
        sale({ sold_at: "2027-01-12T15:00:00Z", price_cents: 750 }),
      ],
      (iso) => iso.slice(0, 10),
    );
    expect(groups.map((g) => [g.event ?? g.day, g.total, g.count, g.open])).toEqual([
      ["New Year Card Show", 1500, 3, 1],
      ["2027-01-12", 1000, 2, 0],
    ]);
  });
});
