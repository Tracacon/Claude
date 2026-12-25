import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, test } from "vitest";

// Only the test loader exposes these pure render builders. The public renderer
// API, collision map, room IDs and multiplayer payload remain unchanged.
type Rect = { x: number; z: number; w: number; d: number; y: number; tone: string };
type Door = { id: string; axis: "x" | "z"; from: number; to: number; left: number; right: number; height: number };
const env: { window: Record<string, unknown>; DasK?: unknown; matchMedia: () => { matches: boolean } } = {
  window: {}, matchMedia: () => ({ matches: false }),
};
for (const name of ["standnummern.v1", "grundriss.v18"]) {
  runInNewContext(readFileSync(`public/rundgang-das-k/${name}.js`, "utf8"), env);
}
const hall = env.DasK as { regions: Rect[]; dealerZones: Rect[]; partitions: Door[] };
const source = readFileSync("public/rundgang-das-k/rundgang.v20.js", "utf8");
runInNewContext(source.replace("return {make};", "return {make,surfaceRectangles,interiorDoors,glassFront,joinedWalls};"), env);
const renderer = env.window.DasKRundgang as {
  surfaceRectangles(regions: Rect[], zones: Rect[], ceiling?: boolean): Rect[];
  interiorDoors(mesh: number[], panes: number[], doors: Door[]): void;
  glassFront(mesh: number[], panes: number[], axis: string, coord: number, begin: number, end: number, height: number, tall?: boolean, frost?: boolean): void;
};
const overlap = (a: Rect, b: Rect) => Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>1e-6 && Math.min(a.z+a.d,b.z+b.d)-Math.max(a.z,b.z)>1e-6;

// Unordered rectangle cover, including the entrance/plaza overlap and dealer
// areas. Every in-room point is represented once, and no cell leaks outside.
test("Boden und Decke haben je eine stabile Fläche statt übereinanderliegender Polygone", () => {
  for (const ceiling of [false, true]) {
    const cells = renderer.surfaceRectangles(hall.regions, hall.dealerZones, ceiling);
    expect(cells.length).toBeGreaterThan(10);
    for (let i=0;i<cells.length;i++) {
      const a=cells[i];
      for(let j=i+1;j<cells.length;j++) expect(overlap(a,cells[j]), `${i}: ${j}`).toBe(false);
    }
    for(let x=.031;x<35;x+=.29)for(let z=.039;z<22.65;z+=.29){
      const inside=(r:Rect)=>x>r.x&&x<r.x+r.w&&z>r.z&&z<r.z+r.d;
      expect(cells.filter(inside).length).toBe(hall.regions.some(r=>(!ceiling||r.tone!=="plaza")&&inside(r))?1:0);
    }
  }
});

type Face = { plane: number; left: number; right: number; bottom: number; top: number };
// Quads have six vertices, nine values each. Only planes normal to the door
// are examined: hidden internal end caps of adjacent solid boxes may touch,
// but their visible front and back faces must never overlap at equal depth.
function faces(mesh:number[], axis:number):Face[]{
  const result:Face[]=[];
  for(let i=0;i<mesh.length;i+=54){
    const vertices=[0,1,2,4].map(n=>mesh.slice(i+n*9,i+n*9+3));
    const plane=vertices[0][axis];
    if(vertices.some(v=>Math.abs(v[axis]-plane)>1e-6))continue;
    const other=axis===0?2:0;
    const positions=vertices.map(v=>v[other]),heights=vertices.map(v=>v[1]);
    const left=Math.min(...positions),right=Math.max(...positions),bottom=Math.min(...heights),top=Math.max(...heights);
    if((right-left)*(top-bottom)<1e-8)continue;
    result.push({plane,left,right,bottom,top});
  }
  return result;
}
function collisions(f:Face[]){
  return f.flatMap((a,i)=>f.slice(i+1).filter(b=>Math.abs(a.plane-b.plane)<1e-5&&Math.min(a.right,b.right)-Math.max(a.left,b.left)>1e-5&&Math.min(a.top,b.top)-Math.max(a.bottom,b.bottom)>1e-5));
}

test("Alle 17 Türportale besitzen getrennte Wand-, Rahmen- und Türblattflächen", () => {
  expect(hall.partitions).toHaveLength(17);
  for(const p of hall.partitions){
    const mesh:number[]=[],panes:number[]=[];
    renderer.interiorDoors(mesh,panes,[p]);
    expect(mesh.length).toBeGreaterThan(0);
    expect(mesh.every(Number.isFinite)&&panes.every(Number.isFinite)).toBe(true);
    const axis=p.axis==="x"?0:2;
    expect(collisions(faces(mesh,axis)),p.id).toHaveLength(0);
    expect(collisions(faces(panes,axis)),p.id).toHaveLength(0);
  }
});

test("Glasfronten besitzen keine doppelten sichtbaren Profile oder Scheiben", () => {
  for(const axis of ["x","z"])for(const size of [.08,.47,1.2,5.75])for(const tall of [true,false]){
    const mesh:number[]=[],panes:number[]=[];
    renderer.glassFront(mesh,panes,axis,2.5,1.2,1.2+size,tall?5.4:3.1,tall,true);
    expect(mesh.length).toBeGreaterThan(0);
    expect(collisions(faces(mesh,axis==="x"?0:2))).toHaveLength(0);
    expect(collisions(faces(panes,axis==="x"?0:2))).toHaveLength(0);
  }
});
