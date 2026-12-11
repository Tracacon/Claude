import { describe, expect, it } from "vitest";
import { FLOOR_BADGES, FLOOR_DEALERS, FLOOR_TABLES, FLOOR_VIEWBOX } from "@/lib/event-floor-plan";

describe("Ausstellerplan New Year Cardshow", () => {
  const [, , width, height] = FLOOR_VIEWBOX.split(" ").map(Number);

  it("hat für jeden Händler mindestens einen Tisch und ein Nummernschild", () => {
    for (const d of FLOOR_DEALERS) {
      expect(FLOOR_TABLES.some((t) => t.nr === d.nr), `Tisch für Stand ${d.nr}`).toBe(true);
      expect(FLOOR_BADGES.some(([nr]) => nr === d.nr), `Schild für Stand ${d.nr}`).toBe(true);
    }
  });

  it("ordnet jeden Tisch einem bekannten Händler zu (außer den hellgrünen ohne Nummer)", () => {
    const known = new Set(FLOOR_DEALERS.map((d) => d.nr));
    for (const t of FLOOR_TABLES) if (t.nr !== null) expect(known.has(t.nr)).toBe(true);
    expect(FLOOR_TABLES.filter((t) => t.nr !== null)).toHaveLength(113);
  });

  it("liegt komplett im sichtbaren Planausschnitt", () => {
    for (const t of FLOOR_TABLES) {
      expect(t.x).toBeGreaterThanOrEqual(0);
      expect(t.y).toBeGreaterThanOrEqual(0);
      expect(t.x + t.w).toBeLessThanOrEqual(width);
      expect(t.y + t.h).toBeLessThanOrEqual(height);
    }
  });
});
