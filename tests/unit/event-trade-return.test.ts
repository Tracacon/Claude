import { describe, expect, it } from "vitest";
import { resolveReturnTarget } from "@/lib/stations-shared";

describe("Rückweg zum Vor-Ort-Tausch", () => {
  it("nimmt nur den Freigabeschlüssel mit genauer Termin-ID an", () => {
    const event = "12345678-9abc-4def-8012-3456789abcde";
    expect(resolveReturnTarget(`tausch-${event.toUpperCase()}`)).toBe(`/termine/${event}/vor-ort`);
    expect(resolveReturnTarget(`tausch-${event}?redirect=https://example.invalid`)).toBeNull();
    expect(resolveReturnTarget(`tausch-//example.invalid/${event}`)).toBeNull();
    expect(resolveReturnTarget(`tausch-${event}/vor-ort`)).toBeNull();
    expect(resolveReturnTarget("messepass")).toBe("/messepass");
    expect(resolveReturnTarget("preis")).toBe("/scannen?modus=preis");
  });
});
