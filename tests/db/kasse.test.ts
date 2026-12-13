import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const admin = uid(971);
const team = uid(972);
const member = uid(973);
const event = uid(974);
type R = Record<string, unknown> & { error?: string; sale?: { number: number; totalCents: number; persons: number }; next?: number };

const tiers = [
  { key: "early", label: "Early Access", from: "10:00", items: [
    { key: "adult", label: "Erwachsene", age: "ab 18 Jahren", cents: 2490 }, { key: "kid", label: "Kinder", age: "0–11 Jahre", cents: 990 }] },
  { key: "regular", label: "Regulär", from: "11:00", items: [
    { key: "adult", label: "Erwachsene", age: "ab 18 Jahren", cents: 1490 }, { key: "kid", label: "Kinder", age: "0–11 Jahre", cents: 100 }] },
  { key: "late", label: "Late Access", from: "14:00", items: [
    { key: "adult", label: "Erwachsene", age: "ab 18 Jahren", cents: 790 }, { key: "kid", label: "Kinder", age: "0–11 Jahre", cents: 100 }] },
];
const q = async <T = R>(user: string, sql: string, params: unknown[]) => (await t.as<{ r: T }>(user, sql, params)).rows[0].r;
const sell = (user: string, number: number, lines: unknown, request = crypto.randomUUID(), at = "15:00", rehearsal = true, method = "bar", tier = "late") =>
  q(user, "select public.pos_sell($1,$2,$3,$4,$5::jsonb,$6,$7::time,$8) as r", [event, rehearsal, request, number, JSON.stringify(lines), method, at, tier]);
const state = (user: string, at: string | null = "15:00", rehearsal = true) => q(user, "select public.pos_state($1,$2,$3::time) as r", [event, rehearsal, at]);
const act = (action: string, number: number | null = null, request: string | null = null) =>
  q(team, "select public.pos_desk_action($1,true,$2,$3,$4) as r", [event,action,number,request]);
const entry = (action:string,revision:number) =>
  q(team,"select public.entry_command_v3($1,true,$2,$3,$4,null,0,false) as r",[event,action,action==="stop"?10:null,revision]);
const kid = [{key:"kid",qty:1,cents:100}];

beforeAll(async () => {
  t = await createDb();
  await t.member(admin, "KasseAdmin");
  await t.member(team, "KasseTeam");
  await t.member(member, "KasseGast");
  await t.db.query("update public.profiles set role='admin' where id=$1", [admin]);
  await t.db.query("update public.profiles set role='team' where id=$1", [team]);
  await t.db.query(
    "insert into public.events (id,odoo_id,name,starts_at,ends_at,published) values ($1,974,'Kassen-Test',now()-interval '1 hour',now()+interval '1 hour',true)",
    [event],
  );
});

it("schützt Buchung, Freigabe und Preise durch Rollen; Wiederholung der Migration bleibt gefahrlos", async () => {
  await t.db.exec(readFileSync(new URL("../../supabase/migrations/20261218090000_kasse.sql",import.meta.url),"utf8"));
  await t.db.exec(readFileSync(new URL("../../supabase/migrations/20261218100000_kasse_aufrufe.sql",import.meta.url),"utf8"));
  await expect(state(member)).rejects.toThrow(/forbidden/);
  await expect(sell(member,1,kid)).rejects.toThrow(/forbidden/);
  await expect(q(member,"select public.pos_desk_action($1,true,'open',null,null) as r",[event])).rejects.toThrow(/forbidden/);
  await expect(q(team,"select public.pos_set_control($1,true) as r",[event])).rejects.toThrow(/forbidden/);
  await expect(q(team,"select public.pos_set_prices($1,$2::jsonb) as r",[event,JSON.stringify(tiers)])).rejects.toThrow(/forbidden/);
  await expect(q(team,"select public.pos_report($1,true) as r",[event])).rejects.toThrow(/forbidden/);
  await expect(q(team,"select public.pos_void($1,true,1,'Tippfehler') as r",[event])).rejects.toThrow(/forbidden/);
  await expect(t.as(team,"select * from public.pos_sales")).rejects.toThrow(/permission denied/);
  await expect(t.as(null,"select public.pos_state($1,true,null)",[event])).rejects.toThrow(/permission denied/);
  expect(await q(admin,"select public.pos_set_prices($1,$2::jsonb) as r",[event,JSON.stringify(tiers)])).toEqual({ok:true});
  expect(await state(team,"10:30")).toMatchObject({tier:{key:"early"},nextTier:{label:"Regulär",from:"11:00"},next:null,deskOpen:false});
  expect(await state(team,"13:59")).toMatchObject({tier:{key:"regular"}});
  expect(await state(team,"14:00")).toMatchObject({tier:{key:"late"},nextTier:null});
  expect(await state(team,"08:00")).toMatchObject({tier:null,open:false});
  expect(await q(admin,"select public.pos_confirm_prices($1) as r",[event])).toEqual({ok:true});
  expect(await state(team,null,false)).toMatchObject({open:false,controlEnabled:false,pricesConfirmed:true});
});

it("vergibt bei geschlossener Kasse weiter, ruft nur eine Nummer auf und bucht Beträge serverseitig", async () => {
  const request = crypto.randomUUID();
  expect(await act("issue",null,request)).toMatchObject({number:1});
  expect(await act("issue",null,request)).toMatchObject({number:1});
  expect(await act("issue",null,crypto.randomUUID())).toMatchObject({number:2});
  expect(await act("issue",null,crypto.randomUUID())).toMatchObject({number:3});
  expect(await sell(team,1,kid)).toEqual({error:"desk_closed"});
  expect(await act("open")).toMatchObject({ok:true});
  expect(await act("next")).toMatchObject({number:1});
  expect(await act("next")).toEqual({error:"current_customer"});
  expect(await sell(team,2,kid)).toEqual({error:"stale",next:1});
  expect(await sell(team,1,kid,crypto.randomUUID(),"14:00",true,"bar","regular")).toEqual({error:"tier_changed"});
  expect(await sell(team,1,[{key:"kid",qty:1,cents:1}])).toEqual({error:"price_changed"});
  expect(await sell(team,1,[{key:"kid",qty:null,cents:100}])).toEqual({error:"invalid"});
  expect(await sell(team,1,[{key:"kid",qty:1,cents:100}],crypto.randomUUID(),"15:00",true,"bitcoin")).toEqual({error:"invalid"});
  const token=crypto.randomUUID();
  const lines=[{key:"adult",qty:1,cents:790},{key:"kid",qty:2,cents:100}];
  expect(await sell(team,1,lines,token)).toMatchObject({sale:{number:1,receipt:1,totalCents:990,persons:3},next:2});
  expect(await sell(team,1,lines,token)).toMatchObject({sale:{number:1,receipt:1},replay:true,next:2});
  expect(await state(team)).toMatchObject({paid:1,entryOpen:false,next:2,paidWaiting:[{number:1,persons:3,called:false}]});
  expect(await act("miss",2)).toMatchObject({ok:true});
  expect(await state(team)).toMatchObject({next:3,paid:1});
  expect(await sell(team,3,kid,crypto.randomUUID(),"15:00",true,"karte")).toMatchObject({sale:{number:3,receipt:2,totalCents:100,persons:1},next:null});
});

it("erzwingt bezahlte und aufgerufene Gruppen erst nach Öffnung, verhindert alte manuelle Umgehung",async()=>{
  expect(await act("paid_call",1)).toEqual({error:"entry_closed"});
  await entry("open",0);
  expect(await act("paid_admit",1)).toEqual({error:"not_paid"});
  expect(await act("paid_call",2)).toEqual({error:"stale"});
  expect(await act("paid_call",1)).toMatchObject({number:1});
  await entry("stop",1);
  expect(await act("paid_admit",1)).toEqual({error:"entry_closed"});
  await entry("open",2);
  expect(await act("paid_admit",1)).toMatchObject({ok:true});
  expect(await act("paid_admit",1)).toEqual({error:"not_paid"});
  expect(await q(team,"select public.entry_command_v3($1,true,'admit',3,0,null,0,true) as r",[event])).toEqual({error:"use_cash_control"});
  expect(await state(team)).toMatchObject({admittedPersons:3,paidWaiting:[{number:3,persons:1,called:false}]});
});

it("storniert mit Grund und verhindert nach einem Storno den Zutritt; Abschluss bleibt nachvollziehbar",async()=>{
  expect(await act("paid_call",3)).toMatchObject({ok:true});
  expect(await q(admin,"select public.pos_void($1,true,2,'x') as r",[event])).toEqual({error:"reason"});
  expect(await q(admin,"select public.pos_void($1,true,2,'Falsche Buchung') as r",[event])).toEqual({ok:true});
  expect(await act("paid_admit",3)).toEqual({error:"not_paid"});
  await expect(t.db.query("update public.pos_sales set total_cents=1 where number=1")).rejects.toThrow(/pos_sales_immutable/);
  await expect(t.db.query("delete from public.pos_sales where number=1")).rejects.toThrow(/pos_sales_immutable/);
  const report=await q(admin,"select public.pos_report($1,true) as r",[event]);
  expect(report).toMatchObject({sales:1,persons:3,totalCents:990,admittedPersons:3,lastNumber:2,numbersMissing:0});
  expect(report.voided).toEqual([expect.objectContaining({number:2,reason:"Falsche Buchung",by:"KasseAdmin",cashier:"KasseTeam"})]);
  await act("close");
  expect(await act("issue",null,crypto.randomUUID())).toMatchObject({number:4});
  expect(await state(team)).toMatchObject({next:null,deskOpen:false,issued:4});
});

it("ruft bezahlte Gruppen blockweise auf, lässt Nachzügler erst nach dem aktuellen Block zu und respektiert den Einlassstopp", async () => {
  const block = (action:string,value:number,expected:number,user=team) =>
    q(user,"select public.pos_entry_block_action($1,true,$2,$3,$4) as r",[event,action,value,expected]);
  const blocks = () => q(team,"select public.pos_entry_blocks($1,true) as r",[event]);
  const screen = () => q(team,"select public.entry_status_v3($1,true,false,false) as r",[event]);
  await expect(block("call",2,0,member)).rejects.toThrow(/forbidden/);
  await act("open"); await act("next");
  for(let n=4;n<=7;n++){
    if(n>4){await act("issue",null,crypto.randomUUID());await act("next");}
    expect(await sell(team,n,kid)).toMatchObject({sale:{number:n}});
  }
  expect(await block("call",2,0)).toEqual({ok:true,number:1});
  expect(await block("call",2,0)).toEqual({error:"stale"});
  expect(await screen()).toMatchObject({paidCalling:[4,5]});
  expect(await block("call",2,1)).toEqual({error:"block_wait"});
  expect(await block("admit",4,1)).toMatchObject({ok:true});
  await t.db.query("update public.entry_numbers set paid_call_at=now()-interval '6 minutes' where event_id=$1 and desk and number=5",[event]);
  expect(await block("call",2,1)).toEqual({ok:true,number:2});
  expect(await screen()).toMatchObject({paidCalling:[6,7]});
  expect(await blocks()).toMatchObject({current:2,waiting:0,open:[{number:6,block:2},{number:7,block:2},{number:5,block:1}]});
  expect(await block("admit",5,2)).toEqual({error:"block_priority"});
  const revision = Number((await screen()).revision);
  await entry("stop",revision);
  expect(await block("admit",6,2)).toEqual({error:"entry_closed"});
  await entry("open",Number((await screen()).revision));
  expect(await block("admit",6,2)).toMatchObject({ok:true});
  expect(await block("admit",7,2)).toMatchObject({ok:true});
  expect(await block("admit",5,2)).toMatchObject({ok:true});
  expect(await block("admit",5,2)).toEqual({error:"not_paid"});
  expect(await blocks()).toMatchObject({open:[],waiting:0});
  expect(await q(admin,"select public.pos_report($1,true) as r",[event])).toMatchObject({persons:7,admittedPersons:7});
});
