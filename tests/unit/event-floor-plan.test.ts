import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FLOOR_AREAS, FLOOR_FOOD_CHILL, FLOOR_BADGES, FLOOR_DEALERS, FLOOR_TABLES, FLOOR_VIEWBOX, standLabel, standPath } from "@/lib/event-floor-plan";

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
    expect(FLOOR_TABLES.filter((t) => t.nr !== null)).toHaveLength(118);
  });

  it("bildet die aktualisierte Reihe an der Trade Area und die Standwechsel ab", () => {
    const row = FLOOR_TABLES.filter(t => t.y === 268.9).sort((a, b) => a.x - b.x);
    expect(row.map(t => [t.nr, t.color])).toEqual([[47, "turquoise"], [47, "turquoise"], [6, "red"], [6, "red"], [4, "red"]]);
    expect(FLOOR_DEALERS.find(s => s.nr === 6)?.name).toBe("Nick 3 Corners");
    expect(FLOOR_DEALERS.find(s => s.nr === 6)?.odoo).toBe(409);
    expect(FLOOR_DEALERS.filter(s => s.name === "Franken Cards")).toHaveLength(1);
    expect(FLOOR_DEALERS.find(s => s.nr === 5)?.name).toBe("Franken Cards");
    expect(FLOOR_DEALERS.find(s => s.nr === 22)?.name).toBe("Dejan");
    expect(FLOOR_DEALERS.find(s => s.nr === 43)?.name).toBe("Emre Il.");
    expect(FLOOR_TABLES.filter(t => t.nr === 11).map(t => [t.x, t.y])).toEqual([[546.1, 89.1], [574.3, 89.1]]);
    expect(FLOOR_TABLES.filter(t => t.nr === null)).toHaveLength(0);
    expect(FLOOR_TABLES.filter(t => t.nr === 42)).toHaveLength(2);
    expect(FLOOR_TABLES.filter(t => t.nr === 30)).toHaveLength(3);
    expect(FLOOR_TABLES.filter(t => t.nr === 33)).toHaveLength(7);
    expect(standLabel(6)).toBe(13);
    expect(standLabel(46)).toBe(46);
    expect(FLOOR_DEALERS.find(d => d.nr === 46)).toEqual({ nr: 46, name: "Burak Ko." });
    expect(FLOOR_TABLES.filter(t => t.nr === 46)).toHaveLength(2);
    expect(FLOOR_TABLES.find(t => t.nr === 46 && t.angle)?.angle).toBe(40);
    expect(FLOOR_TABLES.filter(t => t.nr === 7)).toHaveLength(2);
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

describe("fortlaufende Standnummern", () => {
  it("nummeriert alle Stände von 1 bis zur Standzahl ohne Lücke und doppelte Nummer", () => {
    const labels = FLOOR_DEALERS.map((d) => standLabel(d.nr));
    expect(labels).toEqual(FLOOR_DEALERS.map((_, i) => i + 1));
    expect(new Set(FLOOR_DEALERS.map((d) => d.nr)).size).toBe(FLOOR_DEALERS.length);
  });

  it("zeigt im 3D-Rundgang dieselbe Reihenfolge wie der Plan", () => {
    const file = readFileSync("public/rundgang-das-k/standnummern.v1.js", "utf8");
    const order = JSON.parse(file.match(/const ORDER = (\[[\d,\s]+\])/)![1]) as number[];
    expect(order).toEqual(FLOOR_DEALERS.map((d) => d.nr));
  });
});

it("gleicht alle Teamlisteneinträge und Standlinks mit der beschlossenen Reihenfolge ab", () => {
  const table = readFileSync("docs/STANDNUMMERN.md", "utf8");
  expect(FLOOR_DEALERS).toHaveLength(46);
  for (const { nr, name } of FLOOR_DEALERS) {
    expect(table).toContain(`| ${nr} | ${standLabel(nr)} | ${name} |`);
    expect(standPath("show", nr)).toBe(`/termine/show?stand=${nr}#hallenplan`);
  }
  expect(FLOOR_DEALERS[27]).toMatchObject({ nr: 42, name: "Ahmet Is." });
  expect(FLOOR_DEALERS[5]).toMatchObject({ nr: 34, name: "About Mew" });
  expect(FLOOR_DEALERS[43]).toMatchObject({ nr: 20, name: "Michael Be." });
});
