import {describe,expect,it} from "vitest";
import {HallTickBuffer,loadHallTicks,saveHallTick,removeHallTick,HALL_BATCH_LIMIT,tickDelta, type SavedHallTick} from "@/lib/hall-ticks";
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
});
