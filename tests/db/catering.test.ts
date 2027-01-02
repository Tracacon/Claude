import { beforeAll, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createDb, uid } from "./helpers";
let t:Awaited<ReturnType<typeof createDb>>;
const admin=uid(9901), cat=uid(9902), staff=uid(9903), dealer=uid(9904), second=uid(9905), visitor=uid(9906);
const event="c770cd6b-d38a-4269-ab29-d157e2c71f03", other=uid(9911);
let item:string, order:string;
const rpc=async<T=unknown>(who:string|null,sql:string,args:unknown[]=[]) =>
 (await t.as<{r:T}>(who,`select public.${sql} as r`,args)).rows[0].r;
const request=(who:string,ev=event,stand=3,price=350,req=crypto.randomUUID())=>
 rpc<string>(who,"catering_request($1,$2,$3,$4)",[ev,stand,req,JSON.stringify([{id:item,qty:2,price_cents:price}])]);
beforeAll(async()=>{
 t=await createDb();
 // This legacy integration suite tests post-opening ordering; the exact NYCS cutoff is tested separately.
 // Only the clock boundary is moved in this disposable database, not production.
 await t.db.exec(readFileSync("supabase/migrations/20270102175719_nycs_catering_opening_gate.sql","utf8").replaceAll("2027-01-03T09:00:00Z","1900-01-01T00:00:00Z"));
 for(const [id,n] of [[admin,"Boss"],[cat,"Cat"],[staff,"Team"],[dealer,"Hooked"],[second,"Other"],[visitor,"Visitor"]])await t.member(id,n);
 await t.db.query("update public.profiles set role='admin' where id=$1",[admin]);
 await t.db.query("update public.profiles set role='team' where id=any($1::uuid[])",[[cat,staff]]);
 for(const [id,n] of [[event,9910],[other,9911]])await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values ($1,$2,'Messe',now()-interval '1 hour',now()+interval '5 hours',true)",[id,n]);
 await t.db.query("insert into public.dealer_approvals(user_id,event_id,name,status,source) values ($1,$3,'Hooked','approved','booking'),($2,$3,'Other','approved','booking')",[dealer,second,event]);
 await t.db.query("insert into public.dealer_bookings(event_id,email,name,odoo_partner_id) values ($1,'hooked@example.com','Hooked',260),($1,'other@example.com','Other',317)",[event]);
});
it("default closed, no fabricated menu and known verified stand; event restrictions",async()=>{
 expect(await rpc(dealer,"catering_get($1,false)",[event])).toMatchObject({enabled:false,wait_minutes:null,menu:[],stands:[3],orders:[]});
 expect(await rpc(second,"catering_get($1,false)",[event])).toMatchObject({stands:[9]});
 expect(await rpc(visitor,"catering_events(false)")).toEqual([]);
 await expect(rpc(visitor,"catering_get($1,false)",[event])).rejects.toThrow(/forbidden/);
 await expect(rpc(dealer,"catering_get($1,false)",[other])).rejects.toThrow(/forbidden/);
 await expect(rpc(null,"catering_get($1,false)",[event])).rejects.toThrow(/permission denied/);
 await expect(rpc(cat,"catering_get($1,true)",[event])).rejects.toThrow(/forbidden/);
 await expect(rpc(admin,"catering_admin_config($1,true,15)",[event])).rejects.toThrow(/setup_missing/);
});
it("admin supplies actual prices and authorizes only Cat on this event",async()=>{
 await expect(rpc(cat,"catering_admin_staff($1,$2,true)",[event,cat])).rejects.toThrow(/forbidden/);
 await expect(rpc(admin,"catering_admin_staff($1,$2,true)",[event,visitor])).rejects.toThrow(/invalid_staff/);
 await rpc(admin,"catering_admin_staff($1,$2,true)",[event,cat]);
 item=await rpc<string>(admin,"catering_admin_item($1,null,'Test item','drink',350,true)",[event]);
 await rpc(admin,"catering_admin_config($1,true,15)",[event]);
 expect(await rpc(cat,"catering_events(true)")).toEqual([{id:event,name:"Messe"}]);
 expect(await rpc(staff,"catering_events(true)")).toEqual([]);
 await expect(rpc(cat,"catering_get($1,true)",[other])).rejects.toThrow(/forbidden/);
 await expect(rpc(cat,"catering_admin_get($1)",[event])).rejects.toThrow(/forbidden/);
 expect(await rpc(dealer,"catering_get($1,false)",[event])).toMatchObject({enabled:true,wait_minutes:15,menu:[{name:"Test item",price_cents:350,available:true}]});
});
it("authoritative assignment, security, price snapshot and idempotent retry",async()=>{
 await expect(request(dealer,event,9)).rejects.toThrow(/invalid_stand/);
 await expect(request(visitor)).rejects.toThrow(/forbidden/);
 await expect(request(dealer,other)).rejects.toThrow(/forbidden/);
 await expect(request(dealer,event,3,1)).rejects.toThrow(/menu_changed/);
 const key=crypto.randomUUID(); order=await request(dealer,event,3,350,key);
 expect(await request(dealer,event,3,350,key)).toBe(order);
 expect(await rpc(cat,"catering_get($1,true)",[event])).toMatchObject({orders:[{id:order,stand_nr:3,total_cents:700,status:"requested",items:[{name:"Test item",qty:2,price_cents:350}]}]});
 expect(await rpc(second,"catering_get($1,false)",[event])).toMatchObject({orders:[]});
 await expect(t.as(dealer,"select * from public.catering_orders")).rejects.toThrow(/permission denied/);
 await rpc(admin,"catering_admin_item($1,$2,'Test item','drink',400,true)",[event,item]);
 expect(await rpc(dealer,"catering_get($1,false)",[event])).toMatchObject({orders:[{total_cents:700}]});
 await expect(request(dealer,event,3,350)).rejects.toThrow(/menu_changed/);
});
it("staff status changes only, no skipped or repeated delivery; access revocation",async()=>{
 await expect(rpc(dealer,"catering_status($1,$2,'delivered')",[event,order])).rejects.toThrow(/forbidden/);
 expect(await rpc(cat,"catering_status($1,$2,'delivered')",[event,order])).toBe(false);
 expect(await rpc(cat,"catering_status($1,$2,'preparing')",[event,order])).toBe(true);
 expect(await rpc(cat,"catering_status($1,$2,'delivered')",[event,order])).toBe(true);
 expect(await rpc(cat,"catering_status($1,$2,'cancelled')",[event,order])).toBe(false);
 expect(await rpc(dealer,"catering_get($1,false)",[event])).toMatchObject({orders:[{status:"delivered"}]});
 await rpc(admin,"catering_admin_staff($1,$2,false)",[event,cat]);
 await expect(rpc(cat,"catering_get($1,true)",[event])).rejects.toThrow(/forbidden/);
 expect(await rpc(dealer,"catering_get($1,false)",[event])).toMatchObject({enabled:false});
});
it("manual assignment is only admin-controlled and supports valid plan stands; revoked approval cannot order",async()=>{
 await expect(rpc(admin,"catering_admin_stands($1,$2,'{999}')",[event,dealer])).rejects.toThrow(/invalid_stand/);
 await rpc(admin,"catering_admin_stands($1,$2,'{7,18}')",[event,dealer]);
 expect(await rpc(dealer,"catering_get($1,false)",[event])).toMatchObject({stands:[7,18]});
 await t.db.query("update public.dealer_approvals set status='rejected' where user_id=$1 and event_id=$2",[dealer,event]);
 await expect(rpc(dealer,"catering_get($1,false)",[event])).rejects.toThrow(/forbidden/);
 await t.db.exec(readFileSync("supabase/migrations/20270101100000_catering.sql","utf8"));
});
