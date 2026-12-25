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
  for (const id of ["counter-1", "restaurant-showcase", "restaurant-backbar", "restaurant-window-1"]) {
    const p = hall.props.find((p: {id: string}) => p.id === id);
    expect(p, id).toBeDefined();
    expect(hall.canStand(p.x, p.z), id).toBe(false);
  }
  type Furniture = { id: string; kind: string; area?: string; x: number; z: number; angle?: number };
  const props: Furniture[] = hall.props;
  const count = (area: string, kind: string) => props.filter(p => p.area === area && p.kind === kind).length;
  expect(count("trade", "trade")).toBe(12);
  expect(count("trade", "trade-chair")).toBe(66);
  expect(count("chill", "trade")).toBe(5);
  expect(count("chill", "trade-chair")).toBe(30);
  expect(count("food", "cafe-table")).toBe(17);
  expect(count("food", "cafe-chair")).toBe(48);
  expect(count("food", "cafe-bench")).toBe(7);
  expect(props.filter(p => hall.regionAt(p.x, p.z)?.id === "chill" && ["seat", "beanbag", "cafe-booth"].includes(p.kind))).toHaveLength(0);
  for (const p of props.filter(p => p.area)) {
    const room=hall.regions.find((r: {id: string}) => r.id===p.area);
    expect(hall.objectOutline(p).every(([x,z]: number[])=>x>=room.x-.015&&x<=room.x+room.w+.015&&z>=room.z-.015&&z<=room.z+room.d+.015),p.id).toBe(true);
    expect(hall.canStand(p.x,p.z),p.id).toBe(false);
  }
  // The actual 2×6 plan has chairs only below each wall-adjacent first table.
  for (const col of [1,2]) {
    const tables=props.filter(p=>p.kind==="trade"&&p.id.startsWith("trade-"+col+"-"));
    expect(tables).toHaveLength(6);
    expect(new Set(tables.map(p=>p.x)).size).toBe(1);
    expect(props.filter(p=>p.kind==="trade-chair"&&p.id.startsWith("trade-"+col+"-1-chair-"))).toHaveLength(3);
  }
  // All five chill tables have the same complete six-chair arrangement.
  for (let i=1;i<=5;i++)expect(props.filter(p=>p.id.startsWith("chill-trade-"+i+"-chair-"))).toHaveLength(6);
  for(let z=11.2;z<16.7;z+=.25)expect(hall.canStand(15.875,z),"trade central aisle "+z).toBe(true);
});

test("Neue Restaurantmöbel lassen die Besucherwege zwischen Trade, Restaurant und Chill Area offen", () => {
  for (const [from, to] of [["trade", "food"], ["food", "chill"], ["chill", "trade"], ["east", "chill"], ["entrance", "trade"]]) {
    const a = hall.stations.find((s: {id: string}) => s.id === from);
    const b = hall.stations.find((s: {id: string}) => s.id === to);
    expect(hall.canStand(a.x, a.z), from).toBe(true);
    expect(hall.canStand(b.x, b.z), to).toBe(true);
    expect(hall.route(a, b).length, `${from} → ${to}`).toBeGreaterThan(0);
    expect(hall.route(b, a).length, `${to} → ${from}`).toBeGreaterThan(0);
  }
});
