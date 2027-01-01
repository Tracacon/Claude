import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { createDb,uid } from "./helpers";

let t:Awaited<ReturnType<typeof createDb>>;
const team=uid(1061),admin=uid(1062),guest=uid(1063),event=uid(1064);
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
  await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values ($1,1064,'Kassenprobe',now()-interval '1 hour',now()+interval '1 hour',true)",[event]);
  expect(await rpc(admin,"pos_set_prices($1,$2::jsonb)",[event,JSON.stringify([{key:"regular",label:"Regulär",from:"11:00",items:[{key:"adult",label:"Erwachsene",age:"18+",cents:1490}]}])])).toEqual({ok:true});
  await t.db.exec(readFileSync(new URL("../../supabase/migrations/20261218120000_kasse_direktverkauf.sql",import.meta.url),"utf8"));
  // Danach die neue Datei erneut: sie muss mehrfach ausführbar sein
  await t.db.exec(readFileSync(new URL("../../supabase/migrations/20261224150000_kasse_direkt_und_probe_neustart.sql",import.meta.url),"utf8"));
});

it("verkauft direkt ohne Wartenummer, bewahrt Replay, schützt Tür und quittiert exakt einmal",async()=>{
  expect(await sale()).toEqual({error:"desk_closed"});
  expect(await desk("open")).toMatchObject({ok:true});
  const bad=await sale(0,crypto.randomUUID(),1);
  expect(bad).toEqual({error:"price_changed"});
  const req=crypto.randomUUID(), s=await sale(0,req);
  const code=s.sale?.ticketCode;
  expect(code).toMatch(/^TK-\d{6}-\d{4}-02-[0-9A-F]{12}$/);
  expect(await sale(0,req)).toMatchObject({sale:{ticketCode:code,receipt:1},replay:true});
  expect(await state()).toMatchObject({issued:0,called:0,paid:1,directReady:true,cashWaiting:0,recent:[{ticketCode:code,queueNumber:null,admitted:false}]});
  expect(await ticket(code!,false)).toMatchObject({persons:2,admitted:false});
  expect(await ticket(code!,true)).toEqual({error:"entry_closed"});
  await expect(ticket(code!,false,guest)).rejects.toThrow(/forbidden/);
  expect(await ticket(code!,false,team,false)).toEqual({error:"ticket_invalid"});
  const publicResult=await rpc(null,"entry_status_v3($1,false,false,false)",[event]);
  expect(JSON.stringify(publicResult)).not.toContain(code!);
  await entry("open");
  await entry("stop");
  expect(await ticket(code!,true)).toEqual({error:"entry_closed"});
  await entry("open");
  expect(await ticket(code!.toLowerCase(),true)).toMatchObject({persons:2,admitted:true});
  expect(await ticket(code!,true)).toEqual({error:"ticket_used"});
  expect(await state()).toMatchObject({admittedPersons:2,recent:[{ticketCode:code,admitted:true}]});
  expect(await rpc(admin,"pos_report($1,true)",[event])).toMatchObject({admittedPersons:2,persons:2,sales:1,lastNumber:1,numbersMissing:0});
});

it("verkauft ohne Nummer weiter, während Nummern warten oder aufgerufen sind",async()=>{
  expect(await desk("issue",crypto.randomUUID())).toMatchObject({number:1});
  expect(await sale()).toMatchObject({sale:{receipt:2},next:null});
  expect(await desk("next")).toMatchObject({number:1});
  // Die aufgerufene Nummer bleibt dran, eine falsche Nummer wird weiter abgewiesen
  expect(await sale()).toMatchObject({sale:{receipt:3},next:1});
  expect(await sale(2)).toMatchObject({error:"stale",next:1});
  expect(await sale(1)).toMatchObject({sale:{ticketCode:null,receipt:4},next:null});
  const direct=await sale();
  expect(direct).toMatchObject({sale:{receipt:5}});
  expect(await state()).toMatchObject({issued:1,paid:5,cashWaiting:0,paidWaiting:[{number:1}]});
  expect(await rpc(admin,"pos_void($1,true,5,'Korrektur')",[event])).toEqual({ok:true});
  expect(await ticket(direct.sale!.ticketCode!,true)).toEqual({error:"ticket_void"});
  await expect(t.as(team,"delete from public.pos_direct_admissions")).rejects.toThrow(/permission denied/);
});

it("startet nur die Probe neu; echte Verkäufe, Preise und andere Events bleiben",async()=>{
  const other=uid(1065);
  await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values ($1,1065,'Andere Probe',now()-interval '1 hour',now()+interval '1 hour',true)",[other]);
  await rpc(team,"pos_desk_action($1,true,'issue',null,$2)",[other,crypto.randomUUID()]);
  // Echter Verkauf im selben Event
  expect(await rpc(admin,"pos_confirm_prices($1)",[event])).toMatchObject({ok:true});
  expect(await rpc(admin,"pos_set_control($1,true)",[event])).toMatchObject({ok:true});
  await expect(rpc(team,"pos_desk_action($1,false,'open',null,null)",[event])).rejects.toThrow(/forbidden/);
  await rpc(admin,"pos_desk_action($1,false,'open',null,null)",[event]);
  await t.db.query("update public.pos_tiers set from_time='00:00' where event_id=$1",[event]);
  // Echte Tageskasse nur mit Freigabe (20261226090000_kasse_zugang.sql)
  await t.db.query("insert into public.kasse_access(event_id,user_id,status) values ($1,$2,'unlocked')",[event,team]);
  const live=await rpc(team,"pos_sell($1,false,$2,0,$3,'karte',null,'regular')",[event,crypto.randomUUID(),JSON.stringify([{key:"adult",qty:1,cents:1490}])]);
  expect(live).toMatchObject({sale:{receipt:1}});

  await expect(rpc(guest,"pos_reset_rehearsal($1)",[event])).rejects.toThrow(/forbidden/);
  await expect(rpc(null,"pos_reset_rehearsal($1)",[event])).rejects.toThrow(/permission denied/);
  await expect(t.db.query("delete from public.pos_sales where rehearsal")).rejects.toThrow(/pos_sales_immutable/);
  expect(await state()).toMatchObject({issued:1});

  expect(await rpc(team,"pos_reset_rehearsal($1)",[event])).toEqual({ok:true});
  expect(await state()).toMatchObject({issued:0,called:0,paid:0,admittedPersons:0,cashWaiting:0,next:null,deskOpen:false,entryOpen:false,recent:[],items:[{cents:1490}]});
  expect(await rpc(admin,"pos_report($1,true)",[event])).toMatchObject({sales:0,persons:0,totalCents:0,lastNumber:0,numbersMissing:0});
  expect(await rpc(admin,"pos_report($1,false)",[event])).toMatchObject({sales:1,persons:1,totalCents:1490});
  expect((await t.db.query("select 1 from public.entry_numbers where event_id=$1",[other])).rows).toHaveLength(1);

  // Auch mit gesetztem Schalter bleiben echte Verkäufe unlöschbar
  await expect(t.db.exec("begin; select set_config('tracacon.probe_neustart','an',true); delete from public.pos_sales where not rehearsal; commit;")).rejects.toThrow(/pos_sales_immutable/);
  await t.db.exec("rollback");

  // Danach geht es wieder bei 1 los; doppelt neu starten schadet nicht
  expect(await rpc(team,"pos_reset_rehearsal($1)",[event])).toEqual({ok:true});
  await desk("open");
  expect(await sale()).toMatchObject({sale:{receipt:1}});
  expect(await desk("issue",crypto.randomUUID())).toMatchObject({number:1});
});
