import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Eigene Farbnamen dürfen nicht wie Tailwind-Schriftgrößen heißen.
// Sonst setzt z. B. "text-base" neben der Größe auch die Farbe
// (so war die Titelschrift im Nachtmodus schwarz und im Tagmodus weiß).
const SIZES = ["xs", "sm", "base", "lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl", "7xl", "8xl", "9xl"];

describe("Farben für Tag- und Nachtmodus", () => {
  it("kein Farbname kollidiert mit einer Schriftgröße", () => {
    const css = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");
    const names = [...css.matchAll(/--color-([a-z0-9-]+)\s*:/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(5);
    expect(names.filter((n) => SIZES.includes(n))).toEqual([]);
  });
});
