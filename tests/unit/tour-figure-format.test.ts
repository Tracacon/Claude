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
    large.writeUInt32BE(513, 16);
    const animated = Buffer.from(smallPng);
    animated.write("acTL", 37, "ascii");
    for (const data of [large, smallPng.subarray(0, -4), Buffer.concat([smallPng, Buffer.from("extra")]), animated,
      Buffer.alloc(75_001), Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")]) {
      expect(figureImageType(data)).toBeNull();
    }
  });

  it("akzeptiert zusätzliche harmlose Zusatzblöcke aus Safari, auch Text-/EXIF-Blöcke (Safari), aber keine Animation", () => {
    const withChunk = (kind: string) => Buffer.concat([
      smallPng.subarray(0, 33), Buffer.from([0, 0, 0, 0]), Buffer.from(kind, "ascii"), Buffer.alloc(4), smallPng.subarray(33),
    ]);
    expect(figureImageType(withChunk("vpAg"))).toBe("image/png");
    expect(figureImageType(withChunk("tEXt"))).toBe("image/png");
    expect(figureImageType(withChunk("eXIf"))).toBe("image/png");
    expect(figureImageType(withChunk("acTL"))).toBeNull();
  });
});
