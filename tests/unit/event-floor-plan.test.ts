import { describe, expect, it } from "vitest";
import { FLOOR_AREAS, FLOOR_FOOD_CHILL, FLOOR_BADGES, FLOOR_DEALERS, FLOOR_TABLES, FLOOR_VIEWBOX } from "@/lib/event-floor-plan";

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

  it("verbindet den rechten Rand vom Restaurant mit der Chill Area, ohne einen Tisch zu verdecken", () => {
    const [x, y, w, h] = FLOOR_FOOD_CHILL.bridge;
    const chill = FLOOR_AREAS.find(a => a.key === "chill")?.rect;
    expect(chill).toBeDefined();
    expect(x).toBeLessThan(703.8); // rechte Restaurantkante aus dem Food-Polygon
    expect(x + w).toBeGreaterThan(chill![0]);
    expect(y).toBeGreaterThan(chill![1]);
    expect(y + h).toBeLessThan(chill![1] + chill![3]);
    expect(FLOOR_TABLES.some(t => x < t.x + t.w && x + w > t.x && y < t.y + t.h && y + h > t.y)).toBe(false);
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
