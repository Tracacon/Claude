// „text-base“ ist in dieser App doppeldeutig: Es gibt die Farbe --color-base (Hintergrund von Kopf- und Fußzeile).
// Tailwind macht daraus dann Text in Hintergrundfarbe – unsichtbar. Für 16 px Schrift „text-[1rem]“ verwenden.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx|ts)$/.test(f) ? [p] : [];
  });
}

describe("CSS-Klassen", () => {
  it("kein doppeldeutiges text-base (würde Text unsichtbar machen)", () => {
    const hits = files(join(__dirname, "../../src")).filter((f) => /(^|[\s"':])text-base\b/.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
