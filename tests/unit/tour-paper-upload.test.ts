import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, test } from "vitest";

test.each([
  { transparent: true, fromAI: false },
  { transparent: false, fromAI: false },
  { transparent: true, fromAI: true },
])("preserves native transparency and crops correctly: %j", async ({ transparent, fromAI }) => {
  const size = 80;
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const figure = x >= 23 && x < 57 && y >= 9 && y < 71;
    pixels.set(figure ? [160, 37, 127, 255] : [255, 255, 255, transparent ? 0 : 255], (y * size + x) * 4);
  }
  const canvases: { width: number; height: number }[] = [];
  const box = {
    URL: { createObjectURL: () => "blob:fixture", revokeObjectURL: () => {} },
    Image: class { naturalWidth = size; naturalHeight = size; async decode() {} },
    document: { createElement: () => {
      const canvas = {
        width: 0, height: 0, getContext: () => ({ drawImage() {}, getImageData: () => ({ data: pixels }) }),
        toDataURL: () => "data:image/webp;base64,fixture",
      };
      canvases.push(canvas);
      return canvas;
    } },
    TourPicture: null as null | { draft(file: Blob, fromAI?: boolean): Promise<{ src: string; transparent: boolean }> },
  };
  runInNewContext(readFileSync("public/rundgang-das-k/avatar-bild.js", "utf8"), box);
  expect(await box.TourPicture!.draft(new Blob(["fixture"], { type: transparent ? "image/png" : "image/jpeg" }), fromAI))
    .toEqual({ src: "data:image/webp;base64,fixture", transparent });
  expect([canvases[1].width, canvases[1].height]).toEqual(transparent ? [34, 62] : [80, 80]);
});
