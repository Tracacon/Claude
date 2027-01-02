import {describe,expect,it} from "vitest";
import {HallTickBuffer,loadHallTicks,saveHallTick,removeHallTick,HALL_BATCH_LIMIT,HALL_FIRST_DELAY,hallSendDelay,withOwnTaps,tickDelta, type SavedHallTick} from "@/lib/hall-ticks";
import type {KasseHall} from "@/lib/kasse";
const op=(n:number,delta:SavedHallTick["delta"]=1):SavedHallTick=>({op:`00000000-0000-4000-8000-${n.toString(16).padStart(12,"0")}`,delta,order:n});
function storage():Storage{
 const data=new Map<string,string>();
 return {get length(){return data.size;},getItem:k=>data.get(k)??null,setItem:(k,v)=>{data.set(k,v)},removeItem:k=>{data.delete(k)},key:i=>[...data.keys()][i]??null,clear:()=>{data.clear();}};
}
describe("count queue",()=>{
 it("takes >100 fast taps, replays a lost response and keeps new taps",()=>{
  const b=new HallTickBuffer();for(let i=1;i<=200;i++)b.add(op(i));
  const first=b.batch();expect(first).toHaveLength(HALL_BATCH_LIMIT);
  b.add(op(201,5));b.add(op(202,-1));
  expect(b.batch()).toEqual(first); // response lost; stable UUIDs and exact same payload
  b.acknowledge(first);expect(b.pending).toBe(102);expect(b.delta).toBe(104);
  const second=b.batch();b.acknowledge(second);
  expect(b.batch()).toEqual([op(201,5),op(202,-1)].map(({op,delta})=>({op,delta})));
  b.acknowledge(b.batch());expect(b.pending).toBe(0);
 });
 it("persists each operation independently and isolates event, station and identities",()=>{
  const s=storage(),key="team:event1:live:user1:band";
  saveHallTick(s,key,op(2,5));saveHallTick(s,key,op(1));
  saveHallTick(s,"team:event1:live:user2:band",op(9));
  saveHallTick(s,"team:event1:probe:user1:band",op(8));
  saveHallTick(s,"guest:event1:live:user1:band",op(7));
  const restored=loadHallTicks(s,key);expect(restored).toEqual([op(1),op(2,5)]);expect(tickDelta(restored)).toBe(6);
  removeHallTick(s,key,op(1).op);expect(loadHallTicks(s,key)).toEqual([op(2,5)]);expect(s.length).toBe(4);
 });
 it("sends a single tap at once but at most 20 batches per minute while tapping",()=>{
  expect(hallSendDelay(HALL_FIRST_DELAY,0,100_000)).toBe(200);
  let now=100_000,last=0,sent=0;
  while(now<160_000){now+=hallSendDelay(sent?0:HALL_FIRST_DELAY,last,now);last=now;sent++;now+=150;}
  expect(sent).toBeLessThanOrEqual(21);
 });
 it("does not add taps from before a reload to the confirmed stand",()=>{
  const b=new HallTickBuffer([op(1,5)]);b.add(op(2));
  expect([b.delta,b.freshDelta,b.restored]).toEqual([6,1,true]);
  b.acknowledge([op(1,5)]);expect([b.delta,b.freshDelta,b.restored]).toEqual([1,1,false]);
 });
 it("adds own taps to the shown numbers only, in the right direction",()=>{
  const hall={inside:10,capacity:20,at:null,band:4,out:2,me:"a",people:[{id:"a",name:"A",station:"band",active:true,band:3,out:1},{id:"b",name:"B",station:"band",active:true,band:1,out:1}]} as unknown as KasseHall;
  const up=withOwnTaps(hall,"band",5);
  expect([up.inside,up.band,up.people![0].band,up.people![1].band]).toEqual([15,9,8,1]);
  expect(withOwnTaps(hall,"out",3).inside).toBe(7);
  expect(withOwnTaps(hall,"out",30).inside).toBe(0);
  expect(hall.inside).toBe(10);
  expect(withOwnTaps(hall,"band",0)).toBe(hall);
 });
});
