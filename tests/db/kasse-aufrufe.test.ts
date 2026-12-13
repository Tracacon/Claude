import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createDb, uid } from "./helpers";
import { HOMEPAGE_PRICES, type KasseState } from "@/lib/kasse";

let t: Awaited<ReturnType<typeof createDb>>;
const admin = uid(6670), team = uid(6671), visitor = uid(6672);
beforeAll(async () => {
  t = await createDb();
  await t.member(admin, "AufrufAdmin");
  await t.member(team, "AufrufTeam");
  await t.member(visitor, "AufrufGast");
  await t.db.query("update public.profiles set role='admin' where id=$1", [admin]);
  await t.db.query("update public.profiles set role='team' where id=$1", [team]);
});
afterAll(async () => { await t.db.close(); });

async function prepare(id: number, groups: number) {
  const event = uid(id);
  await t.db.query(
    "insert into public.events (id,odoo_id,name,starts_at,ends_at,published) values ($1,$2,'Probe',now()-interval '1 hour',now()+interval '1 hour',true)",
    [event, id],
  );
  async function rpc<T = unknown>(expr: string, args: unknown[] = [], user = team) {
    return (await t.as<{r:T}>(user, "select public." + expr + " as r", [event, ...args])).rows[0].r;
  }
  const act = (key:string, n:number|null=null, user=team) =>
    rpc("pos_desk_action($1,true,$2,$3,$4)", [key,n,key==="issue" ? crypto.randomUUID() : null],user);
  const state = () => rpc<KasseState>("pos_state($1,true,'12:00'::time)");
  const shown = async () => (await rpc<{paidCalling:number[]}>("entry_status_v3($1,true,false,false)")).paidCalling;
  const door = (key:string,rev:number) => rpc("entry_command_v3($1,true,$2,null,$3,null,0,false)",[key,rev]);
  expect(await rpc("pos_set_prices($1,$2::jsonb)",[JSON.stringify(HOMEPAGE_PRICES)],admin)).toEqual({ok:true});
  for (let n=1;n<=groups;n++) expect(await act("issue")).toMatchObject({number:n});
  expect(await act("open")).toMatchObject({ok:true});
  expect(await act("next")).toMatchObject({number:1});
  for (let n=1;n<=groups;n++) {
    const qty = n===7 ? 3 : 1;
    const sale=await rpc("pos_sell($1,true,$2,$3,$4::jsonb,'bar','12:00'::time,'regular')",
      [crypto.randomUUID(),n,JSON.stringify([{key:"adult",qty,cents:1490}])]);
    expect(sale).toMatchObject({sale:{number:n,persons:qty}});
  }
  await door("open",0);
  return {act,state,shown,door,event,rpc};
}

it("lässt 61 Gruppen der Reihe nach durch, hält alle Aufrufe sichtbar und hat höchstens 20 aktive Nummern", async () => {
  const {act,state,shown}=await prepare(6680,61);
  const active:number[]=[];
  for (let n=1;n<=61;n++) {
    const s=await state();
    expect(s.paidCallLimit).toBe(20);
    expect(s.paidWaiting.find(g=>!g.called && !g.deferred)?.number).toBe(n);
    if (active.length===20) {
      expect(await act("paid_call",n)).toEqual({error:"display_full"});
      expect(await shown()).toEqual(active);
      expect(await act("paid_admit",n)).toEqual({error:"not_paid"});
      expect(await act("paid_admit",active.shift()!)).toMatchObject({ok:true});
    }
    expect(await act("paid_call",n)).toMatchObject({ok:true,number:n});
    active.push(n);
    expect(await shown()).toEqual(active);
  }
  while(active.length) {
    expect(await act("paid_admit",active.shift()!)).toMatchObject({ok:true});
    expect(await shown()).toEqual(active);
  }
  expect(await state()).toMatchObject({paid:61,admitted:61,admittedPersons:63,paidWaiting:[]});
});

it("7 kommt später, 8 geht zuerst. 7 braucht einen neuen Aufruf, die Buchung bleibt erhalten",async()=>{
  const {act,state,shown,door,rpc}=await prepare(6681,8);
  for(let n=1;n<7;n++) {
    await act("paid_call",n);
    await act("paid_admit",n);
  }
  expect(await act("paid_call",7)).toMatchObject({ok:true});
  await expect(act("paid_defer",7,visitor)).rejects.toThrow(/forbidden/);
  expect(await act("paid_defer",7)).toMatchObject({ok:true});
  expect(await act("paid_defer",7)).toEqual({error:"stale"});
  expect(await act("paid_admit",7)).toEqual({error:"not_paid"});
  expect(await shown()).toEqual([]);
  expect(await state()).toMatchObject({paidWaiting:[{number:8,called:false},{number:7,deferred:true,persons:3}]});
  expect(await act("paid_call",8)).toMatchObject({ok:true});
  expect(await act("paid_admit",8)).toMatchObject({ok:true});
  await door("close",1);
  expect(await act("paid_recall",7)).toEqual({error:"entry_closed"});
  await door("open",2);
  expect(await act("paid_recall",7)).toMatchObject({ok:true});
  expect(await shown()).toEqual([7]);
  expect(await act("paid_admit",7)).toMatchObject({ok:true});
  expect(await act("paid_admit",7)).toEqual({error:"not_paid"});
  expect(await state()).toMatchObject({admitted:8,admittedPersons:10,paid:8});
  expect(await rpc("pos_report($1,true)",[],admin)).toMatchObject({persons:10,sales:8,totalCents:14900});
});

it("lässt weder bei voller Anzeige noch nach einem Storno erneut aufrufen",async()=>{
  const {act,shown,rpc,state}=await prepare(6682,21);
  await act("paid_call",1);
  await act("paid_defer",1);
  for(let n=2;n<=21;n++) expect(await act("paid_call",n)).toMatchObject({ok:true});
  expect(await act("paid_recall",1)).toEqual({error:"display_full"});
  expect(await act("paid_defer",2)).toMatchObject({ok:true});
  expect(await act("paid_recall",1)).toMatchObject({ok:true});
  expect(await rpc("pos_void($1,true,2,'Probe Storno')",[],admin)).toMatchObject({ok:true});
  await act("paid_admit",1);
  expect(await act("paid_recall",2)).toEqual({error:"not_paid"});
  expect((await state()).paidWaiting.some(g=>g.number===2)).toBe(false);
  expect(await shown()).toHaveLength(19);
});

it("zeigt bei 60 offenen Altaufrufen weiterhin die nächste Gruppe an, ohne einen weiteren Aufruf zuzulassen",async()=>{
  const {act,event,state,shown}=await prepare(6683,61);
  await t.db.query("update public.entry_numbers set paid_call_at=now() where desk and rehearsal and event_id=$1 and number<=60",[event]);
  expect(await shown()).toEqual(Array.from({length:60},(_,i)=>i+1));
  expect((await state()).paidWaiting[0]).toMatchObject({number:61,called:false});
  expect(await act("paid_call",61)).toEqual({error:"display_full"});
});

it("meldet fehlende Teile von Einlass, Tageskasse und Aufrufsteuerung",async()=>{
  const check=readFileSync(new URL("../../supabase/pruefen/fehlende-teile.sql",import.meta.url),"utf8");
  await t.db.exec("begin");
  try {
    await t.db.exec("alter table public.entry_queues rename to probe_einlass; alter table public.pos_sales rename to probe_verkauf; alter table public.entry_numbers rename column paid_deferred_at to probe_spaeter;");
    const names=(await t.db.query<{was:string}>(check)).rows.map(r=>r.was).join(" ");
    for(const name of ["entry_queues","pos_sales","entry_numbers.paid_deferred_at"]) expect(names).toContain(name);
  } finally { await t.db.exec("rollback"); }
});

it("wechselt die Preisstufe exakt um 11 und 14 Uhr und trennt Proben vom Echtbetrieb",async()=>{
  const {rpc,act}=await prepare(6684,1);
  for (const [at,key] of [["10:59","early"],["11:00","regular"],["13:59","regular"],["14:00","late"]]) {
    expect(await rpc("pos_state($1,true,$2::time)",[at])).toMatchObject({tier:{key}});
  }
  expect(await rpc("pos_state($1,false,null)")).toMatchObject({paid:0,paidWaiting:[],open:false});
  expect(await act("paid_call",1)).toMatchObject({ok:true});
  expect(await act("paid_call",1)).toEqual({error:"not_paid"});
  await expect(t.as(visitor,"select * from public.pos_paid_groups($1,true)",[uid(6684)])).rejects.toThrow(/permission denied/);
});
