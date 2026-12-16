import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const script = readFileSync("public/rundgang-das-k/avatar-bild.js", "utf8");
const prefix = "data:image/webp;base64,";
const data = (length: number) => prefix + "A".repeat(length - prefix.length);

function harness(encode: (width: number, height: number, quality: number, type: string) => string) {
  const size = 420;
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let y = 21; y < 399; y++) {
    for (let x = 70; x < 350; x++) pixels[(y * size + x) * 4 + 3] = 255;
  }
  const compress = vi.fn(encode);
  const revoke = vi.fn();
  const context = {
    URL: { createObjectURL: () => "blob:figure", revokeObjectURL: revoke },
    Image: class {
      naturalWidth = size;
      naturalHeight = size;
      async decode() {}
    },
    document: {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({
          drawImage() {},
          getImageData: () => ({ data: pixels }),
        }),
        toDataURL(type: string, quality: number) {
          return compress(this.width, this.height, quality, type);
        },
      }),
    },
  };
  const draft = runInNewContext(script + "\nTourPicture.draft", context) as
    (input: Blob, ai: boolean) => Promise<{ src: string; transparent: boolean }>;
  return { draft: () => draft(new Blob(["figure"]), true), compress, revoke };
}

describe("Foto-Figur: Größenlimit für das fertige Bild", () => {
  it("verkleinert einen detailreichen transparenten Ausschnitt statt ihn abzulehnen", async () => {
    const { draft, compress, revoke } = harness((_w, h) => data(h > 300 ? 99_000 : 60_000));
    const result = await draft();
    expect(result.src.length).toBeLessThan(99_000);
    expect(result.transparent).toBe(true);
    expect(compress).toHaveBeenNthCalledWith(1, 280, 378, 0.89, "image/webp");
    expect(compress).toHaveBeenLastCalledWith(222, 300, 0.89, "image/webp");
    expect(revoke).toHaveBeenCalledOnce();
  });

  it("behält die Originalgröße und Qualität bei, wenn das Bild passt", async () => {
    const { draft, compress } = harness(() => data(5_000));
    expect((await draft()).src.length).toBe(5_000);
    expect(compress).toHaveBeenCalledExactlyOnceWith(280, 378, 0.89, "image/webp");
  });

  it("nutzt bei fehlendem WebP-Encoder PNG und verkleinert es unter das Limit", async () => {
    const png = "data:image/png;base64,";
    const { draft, compress, revoke } = harness((_w, h) => png + "A".repeat(h > 300 ? 99_000 : 60_000));
    const result = await draft();
    expect(result.src.startsWith(png)).toBe(true);
    expect(result.src.length).toBeLessThan(99_000);
    expect(result.transparent).toBe(true);
    expect(compress.mock.calls.map(([, h, , type]) => [h, type])).toEqual([
      [378, "image/webp"], [360, "image/png"], [300, "image/png"],
    ]);
    expect(revoke).toHaveBeenCalledOnce();
  });
});
