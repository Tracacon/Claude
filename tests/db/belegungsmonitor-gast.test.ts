import {beforeAll,expect,it} from "vitest";
import {createDb,uid} from "./helpers";
import {readFileSync} from "node:fs";
let t:Awaited<ReturnType<typeof createDb>>;
const team=uid(1901), admin=uid(1902), member=uid(1903), ev="c770cd6b-d38a-4269-ab29-d157e2c71f03", other=uid(1904);
const hash=(n:number)=>n.toString(16).padStart(64,"0");
async function call(who:string|null,sql:string,args:unknown[]=[]){return (await t.as<{r:Record<string,unknown>}>(who,`select public.${sql} as r`,args)).rows[0].r;}
async function svc(sql:string,args:unknown[]=[]){await t.db.exec("set role service_role");try{return (await t.db.query<{r:Record<string,unknown>}>(`select public.${sql} as r`,args)).rows[0].r;}finally{await t.db.exec("reset role");}}
const invite=(n:number,rehearsal=true,event=ev)=>call(team,"entry_hall_guest_invite($1,$2,$3)",[event,rehearsal,hash(n)]);
const redeem=(n:number,s:number,event=ev)=>svc("entry_hall_guest_redeem($1,$2,$3)",[event,hash(n),hash(s)]);
const step=(s:number,action:string,place:string|null=null,delta:number|null=null,op:string|null=null,event=ev)=>svc("entry_hall_guest_step($1,$2,$3,$4,$5,$6)",[event,hash(s),action,place,delta,op]);
beforeAll(async()=>{
  t=await createDb();
  for(const [id,n] of [[team,"Team"],[admin,"Admin"],[member,"Member"]])await t.member(id,n);
  await t.db.query("update public.profiles set role='team' where id=$1",[team]);
  await t.db.query("update public.profiles set role='admin' where id=$1",[admin]);
  for(const [id,odoo] of [[ev,1901],[other,1902]])await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values ($1,$2,'Event',now()-interval '1 hour',now()+interval '5 hours',true)",[id,odoo]);
});
it("team creates a single-use event-bound invite, no account role elevation or exposed service RPC",async()=>{
  await expect(call(member,"entry_hall_guest_invite($1,true,$2)",[ev,hash(1)])).rejects.toThrow();
  await expect(call(null,"entry_hall_guest_redeem($1,$2,$3)",[ev,hash(1),hash(2)])).rejects.toThrow();
  const i=await invite(1);
  expect(i.id).toBeTruthy();
  expect(await redeem(1,2,other)).toEqual({error:"expired"});
  const r=await redeem(1,2);expect(r).toMatchObject({rehearsal:true,count:0,place:null});
  expect(await redeem(1,3)).toEqual({error:"expired"});
  expect(await step(2,"status",null,null,null,other)).toEqual({error:"expired"});
  await expect(call(member,"entry_hall_get($1,true)",[ev])).rejects.toThrow();
  await expect(call(member,"entry_hall_guest_step($1,$2,'status',null,null,null)",[ev,hash(2)])).rejects.toThrow();
  expect(Object.keys(r).sort()).toEqual(["count","expires","id","place","rehearsal"].sort());
});
it("counts wristbands and actual exits in the same ledger, retries exactly once and only undoes own counts",async()=>{
  await call(team,"entry_hall_scan($1,true,500)",[ev]);
  expect(await step(2,"choose","entrance")).toMatchObject({place:"entrance",count:0});
  expect(await step(2,"tick","exit",1,uid(2000))).toEqual({error:"invalid"});
  expect(await step(2,"tick","entrance",-1,uid(2000))).toEqual({error:"invalid"});
  expect(await step(2,"tick","entrance",5,uid(2001))).toMatchObject({count:5});
  expect(await step(2,"tick","entrance",5,uid(2001))).toMatchObject({count:5});
  expect(await step(2,"tick","entrance",-1,uid(2002))).toMatchObject({count:4});
  await invite(3);await redeem(3,4);await step(4,"choose","exit");
  expect(await step(4,"tick","exit",5,uid(2003))).toMatchObject({count:5});
  await step(4,"choose","hall-a");
  expect(await step(4,"tick","hall-a",1,uid(2004))).toMatchObject({count:1});
  const h=await call(team,"entry_hall_get($1,true)",[ev]);
  expect(h).toMatchObject({inside:498,scanned:500,band:4,out:6});
  expect(h.people).toEqual(expect.arrayContaining([expect.objectContaining({guest:true,band:4,place:"entrance",active:true}),expect.objectContaining({guest:true,out:6,place:"hall-a",active:true})]));
  expect(await call(admin,"entry_hall_set($1,true,500,700)",[ev])).toMatchObject({inside:500,correction:2,capacity:700});
  expect(await call(team,"entry_hall_scan($1,true,510)",[ev])).toMatchObject({inside:510});
});
it("revocation and expiry fail closed; prior counts remain; rehearsal and live isolated",async()=>{
  const i=await invite(5,false);await redeem(5,6);
  await step(6,"choose","exit");await step(6,"tick","exit",1,uid(2005));
  expect(await call(team,"entry_hall_get($1,false)",[ev])).toMatchObject({out:1,band:0,scanned:null});
  expect(await call(team,"entry_hall_get($1,true)",[ev])).toMatchObject({out:6});
  expect(await call(team,"entry_hall_guest_revoke($1,false,$2)",[ev,i.id])).toEqual({ok:true});
  expect(await step(6,"tick","exit",1,uid(2006))).toEqual({error:"expired"});
  expect(await call(team,"entry_hall_get($1,false)",[ev])).toMatchObject({out:1});
  const unused=await invite(7);
  await t.db.query("update public.entry_hall_guests set invite_until=clock_timestamp()-interval '1 second' where id=$1",[unused.id]);
  expect(await redeem(7,8)).toEqual({error:"expired"});
  await invite(9,true,other);await redeem(9,10,other);
  expect(await step(10,"choose","hall-a",null,null,other)).toEqual({error:"invalid"});
  expect(await step(10,"choose","entrance",null,null,other)).toMatchObject({place:"entrance"});
  await t.db.query("update public.entry_hall_guests set expires_at=clock_timestamp()-interval '1 second' where session_hash=$1",[hash(10)]);
  expect(await step(10,"status",null,null,null,other)).toEqual({error:"expired"});
});
it("migration is repeatable and retains previous counts",async()=>{
  await t.db.exec(readFileSync("supabase/migrations/20261229100000_belegungsmonitor_gast.sql","utf8"));
  expect(await call(team,"entry_hall_get($1,true)",[ev])).toMatchObject({inside:510,band:4,out:6});
});

it("repairs a legacy getter without resetting any count, includes the first and later scanner totals",async()=>{
  // The old standalone hall RPC can overwrite the newer getter when a historical SQL file is replayed.
  const legacy=readFileSync("supabase/migrations/20261225220000_einlass_ordnen.sql","utf8");
  const start=legacy.indexOf("create or replace function public.entry_hall_get(");
  await t.db.exec(legacy.slice(start,legacy.indexOf("\n$$;",start)+4));
  expect(await call(team,"entry_hall_get($1,true)",[ev])).not.toHaveProperty("scanned");
  const repair=readFileSync("supabase/migrations/20270101050000_belegung_scannerstand.sql","utf8");
  await t.db.exec(repair);
  await t.db.exec(repair);
  expect(await call(team,"entry_hall_get($1,true)",[ev])).toMatchObject({inside:510,scanned:510,band:4,out:6,correction:2,capacity:700});
  // Live and rehearsal remain independent. Enter a total twice, don't sum the two totals.
  await call(team,"entry_hall_scan($1,false,400)",[ev]);
  await call(team,"entry_hall_tick($1,false,'band',5)",[ev]);
  expect(await call(team,"entry_hall_scan($1,false,450)",[ev])).toMatchObject({inside:454,scanned:450,band:5,out:1});
  expect(await call(team,"entry_hall_scan($1,false,450)",[ev])).toMatchObject({inside:454,scanned:450});
  // Admin had the capacity form open before the new scanner total arrived.
  expect(await call(admin,"entry_hall_set($1,false,null,900)",[ev])).toMatchObject({inside:454,scanned:450,correction:0,capacity:900});
  expect(await call(team,"entry_hall_scan($1,false,500)",[ev])).toMatchObject({inside:504,scanned:500,correction:0});
  expect(await call(team,"entry_hall_get($1,true)",[ev])).toMatchObject({inside:510,scanned:510});
  await expect(call(member,"entry_hall_get($1,false)",[ev])).rejects.toThrow();
});
