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
