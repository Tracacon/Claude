import { describe, expect, it } from "vitest";
import { physicalQr } from "@/lib/event-pass/physical-model";

describe("QR der Messestation oder des Check-in-Aushangs", () => {
  const host = "app.example.com";
  const code = "7".repeat(24);
  it("leitet nur auf fest vorgegebene lokale QR-Wege", () => {
    expect(physicalQr("https://app.example.com/de/qr/abcde12345?next=https://another.example", host, "en")).toBe("/en/qr/abcde12345");
    expect(physicalQr(`https://www.app.example.com/en/checkin/${code}`, host, "de")).toBe(`/de/checkin/${code}`);
  });
  it("der gedruckte Flyer, fremde Domains und fehlerhafte Wege checken nicht ein", () => {
    expect(physicalQr("https://app.example.com/de/messepass", host, "de")).toBeNull();
    expect(physicalQr("https://not-app.example.com/de/qr/abcde12345", host, "de")).toBeNull();
    expect(physicalQr("https://user@app.example.com/de/qr/abcde12345", host, "de")).toBeNull();
    expect(physicalQr("https://app.example.com/de/checkin/short", host, "de")).toBeNull();
  });
});
