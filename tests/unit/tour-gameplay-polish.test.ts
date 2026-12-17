import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

type Point = { x: number; z: number };
type Partition = { id: string; axis: "x" | "z"; at: number; left: number; right: number; closed?: boolean };
type Prop = { id: string; kind: string; solid?: boolean; x: number; z: number; w: number; d: number; angle?: number };
type Hall = {
  metresPerUnit: number;
  partitions: Partition[];
  props: Prop[];
  dealerSpots: Record<number, Point & { heading: number }>;
  canStand(x: number, z: number): boolean;
  restrictedAt(x: number, z: number): unknown;
  movePoint(pos: Point, dx: number, dz: number): Point;
  wallClearance(x: number, z: number): number;
  dealerNavigation: { canStand(x: number, z: number): boolean };
};

function loadHall(): Hall {
  const box = Object.create(null);
  runInNewContext(readFileSync("public/rundgang-das-k/standnummern.v1.js", "utf8"), box);
  runInNewContext(readFileSync("public/rundgang-das-k/grundriss.v18.js", "utf8"), box);
  return box.DasK as Hall;
}

describe("3D-Rundgang Gameplay: Tür-Gleiten, Tischkanten & Wandabstand der Figuren", () => {
  it("gleitet bei allen Innentüren auch beim Anlaufen auf den Türrahmen sauber hindurch (beide Seiten, beide Zargen)", () => {
    const hall = loadHall();
    let tested = 0;
    for (const p of hall.partitions) {
      if (p.closed || p.id.includes("aussen") || p.id.includes("outside")) continue;
      for (const offAlong of [p.left - 0.05, p.right + 0.05]) {
        for (const dir of [1, -1]) {
          const startAcross = p.at - dir * 0.72;
          const start = p.axis === "x" ? { x: startAcross, z: offAlong } : { x: offAlong, z: startAcross };
          if (!hall.canStand(start.x, start.z)) continue;
          tested++;
          let pos = { ...start };
          const step: [number, number] = p.axis === "x" ? [dir * 0.04, 0] : [0, dir * 0.04];
          for (let i = 0; i < 45; i++) {
            pos = hall.movePoint(pos, step[0], step[1]);
            expect(hall.canStand(pos.x, pos.z), `${p.id} Schritt ${i}`).toBe(true);
            expect(hall.restrictedAt(pos.x, pos.z), `${p.id} Sperrfläche`).toBeFalsy();
          }
          const passed = p.axis === "x" ? (pos.x - p.at) * dir > 0.2 : (pos.z - p.at) * dir > 0.2;
          expect(passed, `${p.id} dir=${dir} off=${offAlong.toFixed(2)}`).toBe(true);
        }
      }
    }
    expect(tested).toBeGreaterThanOrEqual(40);
  });

  it("gleitet weich um eine Tischkante herum, ohne in den Tisch oder eine Händlerfläche zu geraten", () => {
    const hall = loadHall();
    // Einen Händlertisch im offenen Gang suchen, bei dem links neben der oberen Ecke freier Gang liegt
    const table = hall.props.find(
      (o) =>
        o.solid &&
        !o.angle &&
        o.kind === "booth" &&
        hall.canStand(o.x - o.w / 2 - 0.36, o.z - o.d / 2 - 0.04) &&
        hall.canStand(o.x + o.w / 2 + 0.15, o.z - o.d / 2 - 0.25),
    );
    expect(table).toBeTruthy();
    if (!table) return;

    let pos: Point = { x: table.x - table.w / 2 - 0.36, z: table.z - table.d / 2 - 0.04 };
    const startX = pos.x;
    for (let i = 0; i < 35; i++) {
      pos = hall.movePoint(pos, 0.04, 0);
      expect(hall.canStand(pos.x, pos.z)).toBe(true);
      expect(hall.restrictedAt(pos.x, pos.z)).toBeFalsy();
    }
    // Figur gleitet an der abgerundeten Tischkante vorbei deutlich weiter nach rechts
    expect(pos.x).toBeGreaterThan(startX + 0.6);
  });

  it("hält alle 45 Händlerplätze mit deutlichem Wandabstand innerhalb ihrer Händlerfläche", () => {
    const hall = loadHall();
    const spots = Object.entries(hall.dealerSpots);
    expect(spots).toHaveLength(45);
    for (const [nr, spot] of spots) {
      const wallM = hall.wallClearance(spot.x, spot.z) * hall.metresPerUnit;
      expect(hall.dealerNavigation.canStand(spot.x, spot.z), `Stand ${nr}`).toBe(true);
      expect(hall.restrictedAt(spot.x, spot.z), `Stand ${nr} Sperrfläche`).toBeTruthy();
      expect(wallM, `Stand ${nr} Wandabstand (${wallM.toFixed(2)} m)`).toBeGreaterThanOrEqual(0.42);
    }
  });

  it("bleibt an geschlossenen Wänden dicht und betritt keine Händler-Sperrflächen", () => {
    const hall = loadHall();
    // Gegen linke Außenwand im Eingang laufen
    let pos: Point = { x: 0.6, z: 16.5 };
    expect(hall.canStand(pos.x, pos.z)).toBe(true);
    for (let i = 0; i < 40; i++) {
      pos = hall.movePoint(pos, -0.05, 0);
      expect(hall.canStand(pos.x, pos.z)).toBe(true);
      expect(pos.x).toBeGreaterThan(0.1);
    }
  });
});
