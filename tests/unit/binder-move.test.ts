import { describe, expect, it } from "vitest";
import { canMoveBetween } from "@/lib/binder-shared";

describe("Karten zwischen Bindern verschieben", () => {
  it("nie sichtbarer als vorher", () => {
    expect(canMoveBetween(null, "public")).toBe(true);
    expect(canMoveBetween(null, "private")).toBe(true);
    expect(canMoveBetween("public", null)).toBe(true);
    expect(canMoveBetween("private", null)).toBe(false);
    expect(canMoveBetween("private", "followers")).toBe(false);
    expect(canMoveBetween("followers", "public")).toBe(false);
    expect(canMoveBetween("followers", "private")).toBe(true);
  });
});
