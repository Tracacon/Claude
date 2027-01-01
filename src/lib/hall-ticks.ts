/** A physical tap has a stable operation ID; acknowledgements, never local guesses, move the confirmed total. */
export type HallDelta = -1 | 1 | 5;
export type HallTick = {op:string;delta:HallDelta};
export type SavedHallTick = HallTick & {order:number};
export const HALL_BATCH_LIMIT=100;
export const HALL_BATCH_INTERVAL=3000;
const prefix=(scope:string)=>`tc-hall-buffer:v1:${scope}:`;
const valid=(x:unknown):x is SavedHallTick => {
  if(typeof x!=="object"||x===null)return false;
  const p=x as Partial<SavedHallTick>;
  return typeof p.op==="string"&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(p.op)
    &&(p.delta===-1||p.delta===1||p.delta===5)&&Number.isSafeInteger(p.order);
};
export function loadHallTicks(storage:Storage,scope:string):SavedHallTick[]{
  const start=prefix(scope),out:SavedHallTick[]=[];
  for(let i=0;i<storage.length;i++){
    const key=storage.key(i);if(!key?.startsWith(start))continue;
    const value:unknown=JSON.parse(storage.getItem(key)??"null");
    if(!valid(value)||key!==start+value.op)throw new Error("invalid hall tick storage");
    out.push(value);
  }
  return out.sort((a,b)=>a.order-b.order||a.op.localeCompare(b.op));
}
export function saveHallTick(storage:Storage,scope:string,operation:SavedHallTick){
  if(!valid(operation))throw new Error("invalid hall tick");
  storage.setItem(prefix(scope)+operation.op,JSON.stringify(operation));
}
export function removeHallTick(storage:Storage,scope:string,op:string){storage.removeItem(prefix(scope)+op);}
export const tickDelta=(ops:readonly HallTick[])=>ops.reduce((sum,o)=>sum+o.delta,0);

/** Separate the sent snapshot from taps arriving while a request is in flight. */
export class HallTickBuffer {
  private entries:SavedHallTick[];
  constructor(initial:SavedHallTick[]=[]){this.entries=[...initial];}
  get pending(){return this.entries.length;}
  get delta(){return tickDelta(this.entries);}
  add(entry:SavedHallTick){if(!this.entries.some(x=>x.op===entry.op))this.entries.push(entry);}
  batch():HallTick[]{return this.entries.slice(0,HALL_BATCH_LIMIT).map(({op,delta})=>({op,delta}));}
  acknowledge(ops:readonly HallTick[]){const ids=new Set(ops.map(o=>o.op));this.entries=this.entries.filter(o=>!ids.has(o.op));}
}
