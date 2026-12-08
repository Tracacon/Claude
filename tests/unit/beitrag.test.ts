// Beiträge des offiziellen Kontos: Ordner mit Text und Bildern prüfen.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { KONTO, readPostFolder } from "../../scripts/beitrag/index";

describe("Beitrag aus einem Ordner", () => {
  it("liest Text und Bilder (nach Name sortiert)", () => {
    const d = mkdtempSync(join(tmpdir(), "beitrag-"));
    writeFileSync(join(d, "text.md"), "  Hallo Community!  \n");
    writeFileSync(join(d, "2.jpg"), "x");
    writeFileSync(join(d, "1.png"), "x");
    writeFileSync(join(d, "notiz.txt"), "x");
    const r = readPostFolder(d);
    expect(r.caption).toBe("Hallo Community!");
    expect(r.images.map((p) => p.slice(d.length + 1))).toEqual(["1.png", "2.jpg"]);
    rmSync(d, { recursive: true });
  });
  it("verlangt 1 bis 10 Bilder und höchstens 2200 Zeichen", () => {
    const d = mkdtempSync(join(tmpdir(), "beitrag-"));
    writeFileSync(join(d, "text.md"), "Text");
    expect(() => readPostFolder(d)).toThrow(/1 bis 10 Bilder/);
    writeFileSync(join(d, "1.jpg"), "x");
    writeFileSync(join(d, "text.md"), "x".repeat(2201));
    expect(() => readPostFolder(d)).toThrow(/zu lang/);
    rmSync(d, { recursive: true });
  });
  it("postet nur als tracacon.de", () => {
    expect(KONTO).toBe("tracacon.de");
  });
  it("der vorbereitete Bulk-Beitrag ist gültig", () => {
    const r = readPostFolder("beitraege/2026-12-08-bulk");
    expect(r.images).toHaveLength(1);
    expect(r.caption).toContain("Bulk");
  });
});
