import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

type Options = { shirt?: string; hair?: string; style?: string; skin?: string; glasses?: boolean; [key: string]: string | boolean | undefined };
type Detail = { key: string; depth: number; mascot?: boolean; local?: boolean };
type Avatar = {
  detailSlots: (entries: Detail[], previous: Set<string>, limit?: number) => Set<string>;
  fitsVertexBuffer: (capacity: number, cursor: number, sculptFloats: number) => boolean;
  normalize: (value: unknown) => Options;
  fallback: Options;
  options: Record<string, string[]>;
  tagHeight: (value: unknown, dani?: boolean)=>number;
  mesh: (opts?: Options, stride?: number, dani?: boolean, far?: boolean) => Float32Array;
};
const context: { TourAvatar?: Avatar } = {};
runInNewContext(readFileSync(new URL("../../public/rundgang-das-k/avatar-shape.js", import.meta.url), "utf8"), context);
const a=context.TourAvatar!;

describe("Rundgang: Legetrick-Figuren mit räumlicher Geometrie",()=>{
  it("behält die bestehenden Konto- und Multiplayer-Merkmale",()=>{
    expect(a.normalize({shirt:"koralle",hair:"rot",style:"lockig",skin:"tief",glasses:true})).toEqual({
      ...a.fallback,shirt:"koralle",hair:"rot",style:"lockig",skin:"tief",glasses:true,
    });
    expect(a.normalize({shirt:"__proto__",style:"unbekannt"})).toEqual(a.normalize(null));
    expect(a.normalize({style:"kappe"}).hat).toBe("cap");
    expect(a.normalize({style:"kappe",hat:"ohne"}).hat).toBe("ohne");
    expect(a.normalize({hat:{x:1},height:999,pattern:"<script>",shoes:"x",pants:"__proto__",accessory:"bad",name:"PII"})).toEqual(a.fallback);
  });
  it("bleibt für alle Frisuren, Schritte und Dani innerhalb des WebGL-Budgets",()=>{
    for(const style of ["kurz","lang","kappe","lockig"]){
      for(const stride of [-1,0,1]){
        for(const dani of [false,true]){
          const mesh=a.mesh({style,glasses:true},stride,dani,false);
          expect(mesh.length%18).toBe(0);
          expect(mesh.length/6*9).toBeLessThan(40000);
          expect(mesh.every(Number.isFinite)).toBe(true);
        }
      }
    }
  });
  it("zeichnet alle neuen Bausteine mit begrenzter Geometrie, auch als Fernmodell",()=>{
    const base=a.mesh(undefined,0);
    for(const [field,values] of Object.entries(a.options)){
      for(const value of values){
        const normalized=a.normalize({[field]:value});
        expect(normalized[field]).toBe(value);
        const mesh=a.mesh(normalized,0);
        const far=a.mesh(normalized,0,false,true);
        expect(mesh.length%18).toBe(0);
        expect(far.length%18).toBe(0);
        expect(mesh.every(Number.isFinite)&&far.every(Number.isFinite)).toBe(true);
        expect(mesh.length/6*9).toBeLessThan(40000);
        if(value!==a.fallback[field]&&field!=="hatColor"&&field!=="pantsColor"&&field!=="shoesColor")expect(mesh).not.toBe(base);
      }
    }
    const wild={style:"lang",hat:"hasenohren",height:"gross",top:"hoodie",pattern:"punkte",pants:"latzhose",shoes:"hausschuhe",accessory:"fluegel",glasses:true};
    const near=a.mesh(wild,1), far=a.mesh(wild,1,false,true);
    expect(6*near.length/6*9+58*far.length/6*9).toBeLessThan(400000);
    expect(JSON.stringify({type:"pose",x:1,z:2,heading:1,moving:true,avatar:a.normalize(wild)}).length).toBeLessThan(1024);
    expect(a.tagHeight(wild)).toBeGreaterThan(a.tagHeight(null));
    expect(a.tagHeight({height:"klein"})).toBeLessThan(a.tagHeight(null));
    expect(a.mesh(wild,1)).toBe(near);
    expect(a.mesh({...wild,height:"klein"},1)).not.toEqual(near);
  });
  it("hat echten Tiefenraum, ein günstigeres Fernmodell und unterschiedliche Schritte",()=>{
    const near=a.mesh(undefined,0);
    const depth=near.filter((_,i)=>i%6===2);
    expect(Math.max(...depth)-Math.min(...depth)).toBeGreaterThan(.34);
    expect(a.mesh(undefined,0,false,true).length/6).toBeLessThan(300);
    expect(a.mesh(undefined,0)).toBe(near);
    expect(a.mesh(undefined,1)).not.toEqual(near);
    expect(a.mesh(undefined,0,true)).not.toEqual(near);
  });
  it("hat Vorder- und Rückseiten aus verschiedenen Papierlagen statt eines gespiegelten Gesichts",()=>{
    const sculpt=a.mesh({shirt:"koralle",hair:"schwarz",style:"lang",skin:"warm"});
    const chevrons=(test:(z:number,r:number,g:number,b:number)=>boolean)=>{
      let hits=0;
      for(let i=0;i<sculpt.length;i+=6) if(sculpt[i+1]>1.15 && test(sculpt[i+2],sculpt[i+3],sculpt[i+4],sculpt[i+5])) hits++;
      return hits;
    };
    expect(chevrons((z,r,g,b)=>z<-.20&&r>.90&&g>.9&&b>.85)).toBeGreaterThan(30);
    expect(chevrons((z,r,g,b)=>z>.20&&r<.3&&g<.3&&b<.3)).toBeGreaterThan(20);
    expect(chevrons((z,r,g,b)=>z>.20&&r>.90&&g>.9&&b>.85)).toBe(0);
  });
  it("wechselt Detailstufen nicht beim Pendeln um 14 Meter",()=>{
    let prior=new Set<string>();
    const setDepth=(depth:number)=>prior=a.detailSlots([{key:"a",depth}],prior);
    expect(setDepth(13.9).has("a")).toBe(false);
    expect(setDepth(13.4).has("a")).toBe(true);
    for(const depth of [13.99,14.01,13.97,14.45]) expect(setDepth(depth).has("a")).toBe(true);
    expect(setDepth(14.55).has("a")).toBe(false);
    expect(setDepth(14.3).has("a")).toBe(false);
  });
  it("reserviert Local und Dani innerhalb von sechs Plätzen, ohne an der Ranggrenze zu flackern",()=>{
    const crowd:Detail[]=Array.from({length:8},(_,i)=>({key:String(i),depth:3+i*.3}));
    crowd.push({key:"local",depth:0,local:true},{key:"dani",depth:9,mascot:true});
    const prior=a.detailSlots(crowd,new Set());
    expect(prior.size).toBe(6);
    expect(prior.has("local")&&prior.has("dani")).toBe(true);
    expect([...a.detailSlots([...crowd].reverse(),prior)].sort()).toEqual([...prior].sort());
    const reduced=crowd.filter(e=>e.key!=="2");
    expect(a.detailSlots(reduced,prior).size).toBe(6);
    expect(a.detailSlots(reduced,prior).has("4")).toBe(true);
  });
  it("verweigert das ganze nächste Modell, wenn selbst das Fernmodell den Puffer überfüllt",()=>{
    const sculpt=a.mesh(undefined,0,false,true);
    const floats=sculpt.length/6*9;
    expect(a.fitsVertexBuffer(400000,400000-floats,sculpt.length)).toBe(true);
    expect(a.fitsVertexBuffer(400000,400000-floats+9,sculpt.length)).toBe(false);
    expect(a.fitsVertexBuffer(400000,400000,sculpt.length)).toBe(false);
  });
});

it("zeichnet die Vorschau auch ohne WebGL oder bei einem Shaderfehler",()=>{
  const avatarScript=readFileSync(new URL("../../public/rundgang-das-k/avatar-shape.js",import.meta.url),"utf8");
  for(const shaderFails of [false,true]){
    const gl={createProgram:()=>({}),createShader:()=>({}),shaderSource:()=>{},compileShader:()=>{},
      getShaderParameter:()=>false,getShaderInfoLog:()=>"Test error"};
    let fills=0; let draws=0;
    const gradient={addColorStop:()=>{}};
    const ctx={createLinearGradient:()=>gradient,createRadialGradient:()=>gradient,fillRect:()=>{},save:()=>{},restore:()=>{},
      translate:()=>{},scale:()=>{},beginPath:()=>{},moveTo:()=>{},lineTo:()=>{},closePath:()=>{},fill:()=>fills++,stroke:()=>{},drawImage:()=>draws++};
    const document={createElement:()=>({getContext:()=>shaderFails?gl:null})};
    const testContext: {document: typeof document; TourAvatar?: Avatar & {
      preview: (canvas: unknown, opts: unknown, angle: number) => void;
    }}={document};
    runInNewContext(avatarScript,testContext);
    testContext.TourAvatar!.preview({width:270,height:300,getContext:()=>ctx},null,.5);
    expect(fills).toBeGreaterThan(50);
    expect(draws).toBe(0);
    fills=0;
    testContext.TourAvatar!.preview({width:270,height:300,getContext:()=>ctx},null,Math.PI);
    expect(fills).toBeGreaterThan(50);
    expect(draws).toBe(0);
  }
});
