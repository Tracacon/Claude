import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const photo = runInNewContext(
  readFileSync("public/rundgang-das-k/avatar-foto.js", "utf8") + "\nTourPhoto",
) as { isHeif(file: Blob): Promise<boolean>; resizedJpeg(file: Blob): Promise<Blob> };

describe("iPhone-Fotos im Rundgang", () => {
  it("erkennt ein echtes HEIC auch ohne MIME-Typ oder passenden Dateinamen", async () => {
    const file = readFileSync("tests/walkthrough/fixtures/synthetic-upload.heic");
    expect(await photo.isHeif(new Blob([new Uint8Array(file)]))).toBe(true);
    expect(await photo.isHeif(new Blob([new Uint8Array(file)], { type: "application/octet-stream" }))).toBe(true);
  });

  it("behandelt AVIF mit mif1-Kompatibilitätsmarke nicht als HEIC", async () => {
    const header = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypavif"), Buffer.alloc(4), Buffer.from("avifmif1")]);
    expect(await photo.isHeif(new Blob([new Uint8Array(header)], { type: "image/avif" }))).toBe(false);
  });

  it("verwirft beliebige Bytes trotz HEIC-MIME und liest zu große Bilder nicht", async () => {
    expect(await photo.isHeif(new Blob(["kein Bild"], { type: "image/heic" }))).toBe(false);
    await expect(photo.resizedJpeg({ size: 18_000_001 } as Blob)).rejects.toThrow("size");
  });
});
