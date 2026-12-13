import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, test } from "vitest";

test("jeder Stand hat einen sicheren Händlerplatz, graue Flächen bleiben für Gäste gesperrt", () => {
  const box = Object.create(null);
  runInNewContext(readFileSync("public/rundgang-das-k/grundriss.v18.js", "utf8"), box);
  const hall = box.DasK;
  const stands = hall.stations.filter((station: { stand?: object }) => station.stand);
  expect(Object.keys(hall.dealerSpots)).toHaveLength(stands.length);
  for (const [stand, p] of Object.entries<{x: number; z: number}>(hall.dealerSpots)) {
    expect(hall.restrictedAt(p.x, p.z), stand).toBeTruthy();
    expect(hall.dealerNavigation.canStand(p.x, p.z), stand).toBe(true);
    expect(hall.canStand(p.x, p.z), stand).toBe(false);
  }
  const stand = stands.find((s: { stand: { number: number } }) => s.stand.number === 9);
  expect(hall.dealerNavigation.route(hall.dealerSpots[9], stand).length).toBeGreaterThan(0);
  expect(hall.route(stand, hall.dealerSpots[9])).toEqual([]);
});

test("für jeden der 43 Stände stimmen Schild, Buchung und beide Besucherwege überein", async () => {
  const { FLOOR_DEALERS, FLOOR_TABLES, standLabel } = await import("@/lib/event-floor-plan");
  const box = Object.create(null);
  for (const script of ["standnummern.v1", "grundriss.v18"]) {
    runInNewContext(readFileSync(`public/rundgang-das-k/${script}.js`, "utf8"), box);
  }
  const hall = box.DasK;
  const stands = hall.stations.filter((s: { stand?: object }) => s.stand);
  expect(stands).toHaveLength(43);
  expect(stands.map((s: { stand: { number: number } }) => s.stand.number)).toEqual(FLOOR_DEALERS.map(d => d.nr));
  for (const target of stands) {
    const id = target.stand.number;
    expect(target.name).toBe(`Stand ${standLabel(id)}`);
    expect(target.stand.tables).toBe(FLOOR_TABLES.filter(t => t.nr === id).length);
    expect(hall.canStand(target.x, target.z)).toBe(true);
    expect(hall.route(hall.spawn, target).length).toBeGreaterThan(0);
    expect(hall.route(target, hall.spawn).length).toBeGreaterThan(0);
  }
});
