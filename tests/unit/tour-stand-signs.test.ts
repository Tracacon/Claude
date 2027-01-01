import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { tourStands } from "@/lib/tour-stands";

type Point = { x: number; z: number };
type Sign = Point & { id: string; approach: Point | null };
type Station = Point & { id: string; name: string; stand: { number: number; tables: number; signs: Sign[]; logos?: string[] } };
type Title = { text: string; width: number; height?: number; x?: number; y?: number };
type Candidate = { station: Station; pos: Sign; at: { x: number; y: number; depth: number }; metres: number; primary: boolean; active: boolean; near: boolean; opacity: number; radius: number; title: Title | null };
type Rect = { left: number; right: number; top: number; bottom: number };
const root = "public/rundgang-das-k/";
async function load(noLogo=false) {
  const box = { window: {}, URLSearchParams, location:{search:"?termin=c770cd6b-d38a-4269-ab29-d157e2c71f03"},
    Image: class { src=""; complete=true; naturalWidth=100; naturalHeight=100; addEventListener() {} },
    fetch: async () => ({ ok:true, json:async () => ({staende:tourStands([],null,[]).map(s=>noLogo&&s.nr===9?{...s,logos:[]}:s)}) }) };
  for(const name of ["standnummern.v1", "grundriss.v18", "staende.v1"])runInNewContext(readFileSync(root+name+".js","utf8"),box);
  const {DasK}=box as unknown as {DasK:{stations:Station[];spawn:Point;props:(Point&{id:string;number:number;kind:string})[];canStand(x:number,z:number):boolean;route(a:Point,b:Point):Point[];restrictedAt(x:number,z:number):unknown}};
  const {Staende}=box.window as {Staende:{ready:Promise<void>;marker(ctx:unknown,s:Station,x:number,y:number,r:number,a:boolean):void;caption(s:Station):string;tableStation(s:Station,p:Sign):Station;interactionStations:Station[];signCandidates(s:Station,p:Point,project:(p:Point)=>Candidate["at"]|null,visible:(p:Point)=>boolean,scale:number):Candidate[];layoutMarkers(c:Candidate[],w:number,h:number,r?:Rect[]):Candidate[];challengeStand(n:number):unknown;illustratedStands():{stand:number}[]}};
  await Staende.ready;
  return {DasK,Staende};
}

describe("Händlerlogos und Tischrepräsentation",()=>{
  it("hat CardToons acht Tischschilder und genau ein Standkonto; alle Schilder gehören zum echten Plan",async()=>{
    const {DasK,Staende}=await load();
    const vendors=DasK.stations.filter(s=>s.stand);
    expect(vendors).toHaveLength(46);
    const cardtoon=vendors.find(s=>s.stand.number===31)!;
    expect(cardtoon.stand.signs).toHaveLength(8);
    expect(Staende.caption(cardtoon)).toContain("CardToon · 8 Tische");
    const points=vendors.flatMap(s=>s.stand.signs);
    expect(new Set(points.map(p=>p.id)).size).toBe(118);
    for(const s of vendors){
      expect(s.stand.signs.length).toBe(s.stand.tables);
      for(const p of s.stand.signs){
        expect(DasK.props.find(t=>t.id===p.id)?.number).toBe(s.stand.number);
        const linked=Staende.tableStation(s,p);
        expect(linked.id).toBe(s.id);expect(linked.stand).toBe(s.stand);expect(linked.name).toBe(s.name);
        expect(DasK.canStand(linked.x,linked.z)).toBe(true);
        expect(DasK.restrictedAt(linked.x,linked.z)).toBeFalsy();
        expect(DasK.route(DasK.spawn,linked).length).toBeGreaterThan(0);
      }
    }
  });
  it("zeigt nur das Logo, niemals den Körper der Legetrick-Figur, auch wenn ein Logo fehlt",async()=>{
    for(const noLogo of [false,true]){
      const {DasK,Staende}=await load(noLogo);
      const booth=DasK.stations.find(s=>s.stand?.number===9)!;
      expect(Staende.illustratedStands().some(s=>s.stand===9)).toBe(true);
      expect(Staende.challengeStand(9)).toBeUndefined();
      const drawn:string[]=[];const labels:string[]=[];
      const ctx={save(){},restore(){},beginPath(){},arc(){},fill(){},clip(){},stroke(){},drawImage(img:{src:string}){drawn.push(img.src)},fillText(t:string){labels.push(t)}};
      Staende.marker(ctx,booth,40,40,20,false);
      expect(drawn).toEqual(noLogo?[]:["/hallenplan/das-k-2027/stand-9.webp"]);
      expect(labels).toEqual(noLogo?["9"]:[]);
    }
  });
  it("zeigt fern nur eine Marke, nahe alle sichtbaren Tische, nicht durch Wände",async()=>{
    const {Staende}=await load();
    const s={id:"stand-test",name:"Test",x:0,z:0,stand:{number:31,tables:8,signs:Array.from({length:8},(_,i)=>({id:String(i),x:(i-3.5)*.8,z:0,approach:null}))}};
    const project=(p:Point)=>({x:250+p.x*60,y:200,depth:5});
    expect(Staende.signCandidates(s,{x:0,z:8},project,()=>true,1)).toHaveLength(1);
    expect(Staende.signCandidates(s,{x:0,z:3},project,()=>true,1)).toHaveLength(8);
    expect(Staende.signCandidates(s,{x:0,z:3},project,p=>p.x>0,1)).toHaveLength(4);
    expect(Staende.signCandidates(s,{x:0,z:11},project,()=>true,1)).toHaveLength(0);
  });
  it("reserviert die volle Fläche von Logo, Gesicht und Name; maximal ein Name pro Stand",async()=>{
    const {Staende,DasK}=await load();
    const s=DasK.stations.find(s=>s.stand?.number===31)!;
    const other=DasK.stations.find(s=>s.stand?.number===9)!;
    const item=(station:Station,x:number,y:number,depth:number,primary=true):Candidate=>({station,pos:station.stand.signs[0],at:{x,y,depth},metres:4,primary,near:false,active:false,radius:20,opacity:1,title:{text:station.name,width:150,height:23}});
    const face={left:280,right:326,top:100,bottom:160};
    const result=Staende.layoutMarkers([item(s,110,220,1),item(s,175,220,2,false),item(other,130,220,4),item(other,303,130,1),item(other,310,220,1)],390,500,[face]);
    expect(result).toHaveLength(3);
    expect(result.filter(p=>p.station===s&&p.title)).toHaveLength(1);
    expect(result.some(p=>p.at.y===130)).toBe(false);
    const rects:Rect[]=[face];for(const p of result){
      rects.push({left:p.at.x-p.radius-4,right:p.at.x+p.radius+4,top:p.at.y-p.radius-4,bottom:p.at.y+p.radius+4});
      if(p.title){const {x,y,width,height}=p.title as Required<Title>;rects.push({left:x-width/2,right:x+width/2,top:y-height/2,bottom:y+height/2});}
    }
    for(let i=0;i<rects.length;i++)for(let j=i+1;j<rects.length;j++){
      const a=rects[i],b=rects[j];expect(a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top).toBe(false);
    }
  });
});
