import { describe, expect, it } from "vitest";
import { figureImageType } from "../../workers/rundgang-figur-format.js";

const smallPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==",
  "base64",
);
describe("gespeicherte Figurenbilder", () => {
  it("erkennt ein kleines PNG und das bisherige WebP", () => {
    expect(figureImageType(smallPng)).toBe("image/png");
    expect(figureImageType(Buffer.from("RIFF0000WEBP00000000"))).toBe("image/webp");
  });

  it("weist große, abgeschnittene, angehängte und fremde Formate zurück", () => {
    const large = Buffer.from(smallPng);
    large.writeUInt32BE(421, 16);
    const animated = Buffer.from(smallPng);
    animated.write("acTL", 37, "ascii");
    for (const data of [large, smallPng.subarray(0, -4), Buffer.concat([smallPng, Buffer.from("extra")]), animated,
      Buffer.alloc(75_001), Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")]) {
      expect(figureImageType(data)).toBeNull();
    }
  });
});
