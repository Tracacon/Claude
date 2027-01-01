import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { centsToInput, parseEuroToCents } from "@/lib/marketplace";

describe("Preis-Eingabe", () => {
  it.each([["12.50", 1250], ["12,50", 1250], ["12.5", 1250], ["12,5", 1250], ["12", 1200], ["1.250", 125000], ["1.250,00", 125000], ["1250,50", 125050], [" 12,50 € ", 1250], ["0.99", 99]])("%s", (text, cents) => {
    expect(parseEuroToCents(text)).toBe(cents);
    expect(parseEuroToCents(centsToInput(cents))).toBe(cents);
  });
  it("lehnt Unklares ab, statt zu raten", () => {
    for (const text of ["12.505,5x", "12,505", "1.25.0", "-5", "abc", "12..5"]) expect(parseEuroToCents(text)).toBeNaN();
    expect(parseEuroToCents("  ")).toBeNull();
  });
  it("kein Preisfeld entfernt Punkte von Hand (macht aus 12.50 sonst 1.250 €)", () => {
    const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx"));
    expect(files.filter((f) => /price\w*\.replace\(\/\\\.\/g/.test(readFileSync(join("src", f), "utf8")))).toEqual([]);
  });
});
