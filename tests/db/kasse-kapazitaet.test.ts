import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { createDb,uid } from "./helpers";

let t:Awaited<ReturnType<typeof createDb>>;
const team=uid(1061),admin=uid(1062),guest=uid(1063),event=uid(1065);
type R=Record<string,unknown>&{sale?:{ticketCode?:string;receipt:number};};
const rpc=async (who:string|null, sql:string,args:unknown[]) => (await t.as<{r:R}>(who,`select public.${sql} as r`,args)).rows[0].r;
const desk=(action:string,request:string|null=null)=>rpc(team,"pos_desk_action($1,true,$2,null,$3)",[event,action,request]);
const entry=async (action:string)=>{
  const s=await rpc(team,"entry_status_v3($1,true,true,false)",[event]);
  return rpc(team,"entry_command_v3($1,true,$2,$3,$4,null,0,false)",[event,action,action==="stop"?10:null,s?.revision ?? 0]);
};
const sale=(n=0,request=crypto.randomUUID(),cents=1490)=>rpc(team,"pos_sell($1,true,$2,$3,$4,'bar','12:00','regular')",
  [event,request,n,JSON.stringify([{key:"adult",qty:2,cents}])]);
const ticket=(code:string,admit:boolean,who=team,rehearsal=true)=>rpc(who,"pos_direct_ticket($1,$2,$3,$4)",[event,rehearsal,code,admit]);
const state=()=>rpc(team,"pos_state($1,true,'12:00')",[event]);

beforeAll(async()=>{
  t=await createDb();
  for(const [id,n] of [[team,"KassenTeam"],[admin,"KassenAdmin"],[guest,"KassenGast"]]) await t.member(id,n);
  await t.db.query("update public.profiles set role='team' where id=$1",[team]);
  await t.db.query("update public.profiles set role='admin' where id=$1",[admin]);
  await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values ($1,1065,'Kassenprobe',now()-interval '1 hour',now()+interval '1 hour',true)",[event]);
  expect(await rpc(admin,"pos_set_prices($1,$2::jsonb)",[event,JSON.stringify([{key:"regular",label:"Regulär",from:"11:00",items:[{key:"adult",label:"Erwachsene",age:"18+",cents:1490}]}])])).toEqual({ok:true});
  await t.db.exec(readFileSync(new URL("../../supabase/migrations/20261218120000_kasse_direktverkauf.sql",import.meta.url),"utf8"));
});

it("Halle voll sperrt alte Geräte, Direktkarten und Blöcke, die Kasse bleibt unabhängig",async()=>{
  await t.db.exec(readFileSync(new URL("../../supabase/migrations/20261219100000_einlass_kapazitaet.sql", import.meta.url),"utf8"));
  const status=()=>rpc(team,"entry_status_v3($1,true,true,false)",[event]);
  const cmd=(action:string, revision:unknown, desk=false, who=team)=>
    rpc(who,"entry_command_v3($1,true,$2,5,$3,$4,3,$5)",[event,action,revision,crypto.randomUUID(),desk]);
  const block=(action:string, value:number, expected:number)=>
    rpc(team,"pos_entry_block_action($1,true,$2,$3,$4)",[event,action,value,expected]);
  expect(await desk("open")).toMatchObject({ok:true});
  expect(await entry("open")).toMatchObject({state:{closed:false}});
  expect(await desk("issue",crypto.randomUUID())).toMatchObject({number:1});
  expect(await desk("next")).toMatchObject({number:1});
  expect(await sale(1)).toMatchObject({sale:{number:1}});
  expect(await block("call",1,0)).toMatchObject({ok:true});
  const start=(await status()).revision;
  await expect(cmd("hold",start,false,guest)).rejects.toThrow(/forbidden/);
  expect(await cmd("hold",start,true)).toMatchObject({error:"invalid"});
  expect(await cmd("stop",start)).toMatchObject({state:{firstBatch:3}});
  expect(await cmd("hold",(await status()).revision)).toMatchObject({state:{capacityHold:true,firstBatch:0,paidCalling:[]}});
  const rev=(await status()).revision;
  expect(await cmd("issue",rev)).toMatchObject({number:1});
  for (const action of ["open","stop","adjust","plan","call","admit"]) {
    expect(await cmd(action,rev)).toMatchObject({error:"stopped"});
  }
  expect(await cmd("release",start)).toMatchObject({error:"updated"});
  expect(await state()).toMatchObject({entryOpen:false,open:true});
  const code=(await sale()).sale!.ticketCode!;
  expect(await ticket(code,true)).toMatchObject({error:"entry_closed"});
  expect(await block("call",1,0)).toMatchObject({error:"entry_closed"});
  expect(await block("admit",1,1)).toMatchObject({error:"entry_closed"});
  expect(await status()).toMatchObject({capacityHold:true,calledThrough:0});
  expect(await rpc(null,"entry_status_v3($1,false,false,false)",[event])).toBeNull();
  expect(await cmd("release",rev)).toMatchObject({state:{stopUntil:null,calledThrough:0,issued:1}});
  expect(await cmd("release",rev)).toMatchObject({error:"updated"});
  expect(await status()).toMatchObject({paidCalling:[1]});
  expect(await block("admit",1,1)).toMatchObject({ok:true});
  expect(await ticket(code,true)).toMatchObject({admitted:true});
  expect(await ticket(code,true)).toMatchObject({error:"ticket_used"});
});

it("startet die Sperre auch ohne vorherige Öffnung und trennt Teamdaten vom öffentlichen Bildschirm",async()=>{
  const id=uid(1091);
  await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values ($1,1091,'Kontrolltest',now()-interval '1 hour',now()+interval '1 hour',true)",[id]);
  const cmd=(key:string,revision:number)=>rpc(team,"entry_command_v3($1,false,$2,null,$3,null,null,false)",[id,key,revision]);
  expect(await cmd("hold",0)).toMatchObject({state:{capacityHold:true,revision:1}});
  const publicState=await rpc(null,"entry_status_v3($1,false,false,false)",[id]);
  expect(publicState).toMatchObject({capacityHold:true,paidCalling:[]});
  for (const key of ["issued","firstBatch","waitingAtDoor","admitted"]) expect(publicState).not.toHaveProperty(key);
  await expect(t.as(team,"select public.entry_capacity_stop($1,false,1,true)",[id])).rejects.toThrow(/permission denied/);
  expect(await cmd("release",1)).toMatchObject({state:{stopUntil:null,revision:2}});
});
