import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, test } from "vitest";

const sandbox = Object.create(null);
for (const script of ["standnummern.v1", "grundriss.v18"]) {
  runInNewContext(readFileSync(`public/rundgang-das-k/${script}.js`, "utf8"), sandbox);
}
const hall = sandbox.DasK;
type Seat = { id: string; table: number; x: number; z: number; approach: {x: number; z: number} };
test("the eight virtual seats correspond to the existing chairs, not merchant table IDs", () => {
  const seats: Seat[] = hall.tradeSeats;
  expect(seats).toHaveLength(8);
  expect(new Set(seats.map(s => s.id)).size).toBe(8);
  expect(seats.filter(s => s.table === 1)).toHaveLength(3);
  expect(seats.filter(s => s.table === 2)).toHaveLength(3);
  expect(seats.filter(s => s.table === 3)).toHaveLength(2);
  for (const seat of seats) {
    expect(hall.props.some((p: {kind: string; x: number; z: number}) =>
      p.kind === "trade-chair" && p.x === seat.x && p.z === seat.z)).toBe(true);
    expect(hall.canStand(seat.x, seat.z)).toBe(false);
    expect(hall.canStand(seat.approach.x, seat.approach.z)).toBe(true);
    expect(hall.route(hall.spawn, seat.approach).length).toBeGreaterThan(0);
    expect(hall.route(seat.approach, hall.spawn).length).toBeGreaterThan(0);
  }
});
