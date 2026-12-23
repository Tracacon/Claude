import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, test } from "vitest";

const sandbox = Object.create(null);
for (const script of ["standnummern.v1", "grundriss.v18"]) {
  runInNewContext(readFileSync(`public/rundgang-das-k/${script}.js`, "utf8"), sandbox);
}
const hall = sandbox.DasK;

test("Restaurant und Trade Area behalten Front, rote Wände und Mobiliar aus dem Standortmodell", () => {
  for (const id of ["food:bottom", "trade:left"]) {
    const sections = hall.walls.filter((w: {id: string}) => w.id === id);
    expect(sections.length).toBeGreaterThan(0);
    expect(sections.every((w: {material: string; bistroGlazing?: boolean}) => w.material === "glass" && w.bistroGlazing)).toBe(true);
  }
  expect(hall.walls.some((w: {id: string; color?: string}) => w.id === "food:left" && w.color === "#8b2839")).toBe(true);
  for (const id of ["counter-1", "restaurant-showcase", "restaurant-backbar", "restaurant-booth-two"]) {
    const p = hall.props.find((p: {id: string}) => p.id === id);
    expect(p, id).toBeDefined();
    expect(hall.canStand(p.x, p.z), id).toBe(false);
  }
  expect(hall.props.filter((p: {kind: string}) => p.kind === "trade-chair")).toHaveLength(8);
});

test("Neue Restaurantmöbel lassen die Besucherwege zwischen Trade, Restaurant und Chill Area offen", () => {
  for (const [from, to] of [["trade", "food"], ["food", "chill"], ["chill", "trade"]]) {
    const a = hall.stations.find((s: {id: string}) => s.id === from);
    const b = hall.stations.find((s: {id: string}) => s.id === to);
    expect(hall.canStand(a.x, a.z), from).toBe(true);
    expect(hall.canStand(b.x, b.z), to).toBe(true);
    expect(hall.route(a, b).length, `${from} → ${to}`).toBeGreaterThan(0);
    expect(hall.route(b, a).length, `${to} → ${from}`).toBeGreaterThan(0);
  }
});
