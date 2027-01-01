import {readFileSync} from "node:fs";
import {expect,it} from "vitest";
import {createDb,uid} from "./helpers";

const bundle=readFileSync("supabase/nachholen/belegungsmonitor-komplett.sql","utf8");
const repair=["20270101050000_belegung_scannerstand.sql","20270101060000_belegung_warteliste.sql", "20270101080000_hallenzaehler_batch.sql"];
const stations="20261225230000_hallenzaehler_stationen.sql",guests="20261229100000_belegungsmonitor_gast.sql",wait="20270101020000_einlass_warteliste_verknuepft.sql";
const base=[...repair,"20270101040000_warteliste_teamfreigabe.sql"];
const ev=uid(2190),admin=uid(2191);
async function setup(skip:string[]){
 const t=await createDb(skip);
 await t.member(admin,"NachholAdmin");
 await t.db.query("update public.profiles set role='admin' where id=$1",[admin]);
 await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values ($1,2190,'Probe',now()-interval '1 hour',now()+interval '5 hours',true)",[ev]);
 const rpc=async(sql:string,args:unknown[]=[ev])=>(await t.as<{r:Record<string,unknown>}>(admin,"select public."+sql+" r",args)).rows[0].r;
 return {t,rpc};
}
it("repairs a legacy counter with no station tables and retains its prior eight people",async()=>{
 const {t,rpc}=await setup([...base,stations,guests]);
 expect(await rpc("entry_hall_change($1,true,8)")).toMatchObject({inside:8});
 await t.db.exec(bundle);
 expect(await rpc("entry_hall_get($1,true)")).toMatchObject({inside:8,correction:8,paidWait:0});
 expect(await rpc("entry_hall_scan($1,true,50)")).toMatchObject({inside:58,scanned:50,correction:8});
 await t.db.exec(bundle);
 expect(await rpc("entry_hall_get($1,true)")).toMatchObject({inside:58,scanned:50,correction:8});
 await t.db.close();
});
it("restores guest table without altering existing scanner totals and ticks",async()=>{
 const {t,rpc}=await setup([...base,guests]);
 await rpc("entry_hall_scan($1,true,450)");
 await rpc("entry_hall_tick($1,true,'band',5)");
 await rpc("entry_hall_tick($1,true,'out',1)");
 expect(await rpc("entry_hall_get($1,true)")).toMatchObject({inside:454,scanned:450});
 await t.db.exec(bundle);
 expect(await rpc("entry_hall_get($1,true)")).toMatchObject({inside:454,scanned:450,paidWait:0,band:5,out:1});
 expect(await rpc("entry_hall_guest_invite($1,true,$2)",[ev,"a".repeat(64)])).toHaveProperty("id");
 await t.db.close();
});
it("installs missing linked waitlist and count ledger when basic desk claims exist",async()=>{
 const {t,rpc}=await setup([...base,wait,"20270101030000_monitor_fernsteuerung.sql"]);
 await t.db.exec(bundle);
 expect(await rpc("entry_hall_get($1,true)")).toMatchObject({inside:0,paidWait:0});
 await rpc("entry_command_v3($1,true,'stop',10,0,null,0,false)");
 expect(await rpc("entry_wait_direct_cash($1,true,$2,$3,2)",[ev,crypto.randomUUID(),"A".repeat(24)])).toMatchObject({from:1,to:2});
 const v=async()=>Number((await rpc("entry_status_v3($1,true,true,false)")).revision);
 await rpc("entry_command_v3($1,true,'open',null,$2,null,0,false)",[ev,await v()]);
 await rpc("entry_command_v3($1,true,'call',2,$2,null,0,false)",[ev,await v()]);
 await rpc("entry_command_v3($1,true,'admit',1,$2,null,0,false)",[ev,await v()]);
 expect(await rpc("entry_hall_get($1,true)")).toMatchObject({inside:1,paidWait:1});
 await t.db.exec(bundle);
 expect(await rpc("entry_hall_get($1,true)")).toMatchObject({inside:1,paidWait:1});
 await t.db.close();
});
