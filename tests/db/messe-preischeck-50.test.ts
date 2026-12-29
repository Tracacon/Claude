import { beforeAll, afterAll, expect, it } from "vitest";
import { createDb, uid } from "./helpers";
import { readFileSync } from "node:fs";
const eid=uid(9900), code="b".repeat(64), guest="a".repeat(64), other="c".repeat(64);
let t: Awaited<ReturnType<typeof createDb>>;
const rpc=async <T>(sql:string,args:unknown[]=[]) => (await t.db.query<{v:T}>(sql,args)).rows[0]?.v;
const claim=(g:string,n:number)=>rpc<{status:string;left:number|null}>("select public.claim_messe_scan_with_left($1,$2,$3) as v",[eid,g,uid(n)]);
const left=(g:string)=>rpc<number>("select public.messe_scan_left($1,$2) as v",[eid,g]);
beforeAll(async()=>{
 t=await createDb();
 await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values($1,99900,'Synthetic fair 50',now()-interval '1 hour',now()+interval '1 hour',true)",[eid]);
 await t.db.query("insert into public.messe_scan_events(event_id,code_hash,opens_at,closes_at,enabled) values($1,$2,now()-interval '1 hour',now()+interval '1 hour',true)",[eid,code]);
},120000);
afterAll(async()=>{ await t?.db.close(); });
it("limits every signed browser to 50 admitted attempts, even after rolling entries are purged; other browsers and normal credits stay separate",async()=>{
 expect(await left(guest)).toBe(50);
 for(let i=1;i<=49;i++){
   expect(await claim(guest,i+10000)).toEqual({status:"ok",left:50-i});
   // Simulate wait and rolling-window cleanup without changing the persistent usage.
   await t.db.query("update public.messe_scan_attempts set created_at=now()-interval '4 minutes' where event_id=$1",[eid]);
 }
 const burst=await Promise.all([claim(guest,11000),claim(guest,11001),claim(guest,11002)]);
 expect(burst.filter(r=>r.status==="ok")).toEqual([{status:"ok",left:0}]);
 expect(burst.filter(r=>r.status==="guest_empty")).toHaveLength(2);
 expect(await left(guest)).toBe(0);
 expect(await rpc("select public.claim_messe_scan($1,$2,$3) as v",[eid,guest,uid(11003)])).toBe("guest_empty");
 expect(await claim(other,11004)).toEqual({status:"ok",left:49});
 expect(await left(other)).toBe(49);
 expect(await rpc("select public.guest_scans_left($1) as v",[guest])).toBe(10);
 expect(await rpc("select scans as v from public.messe_scan_events where event_id=$1",[eid])).toBe(51);
},120000);
it("usage and RPC are private, migration repeat preserves counts, event off closes both",async()=>{
 for(const sql of ["select * from public.messe_scan_guest_usage",`select public.messe_scan_left('${eid}','${guest}')`,`select public.claim_messe_scan_with_left('${eid}','${guest}','${uid(11005)}')`]) await expect(t.as(null,sql)).rejects.toThrow(/permission denied/);
 await t.db.exec(readFileSync("supabase/migrations/20261229110000_messe_preischeck_50.sql","utf8"));
 expect(await left(guest)).toBe(0);
 expect(await left(other)).toBe(49);
 await t.db.query("update public.messe_scan_events set enabled=false where event_id=$1",[eid]);
 expect(await left(other)).toBeNull();
 expect(await claim(other,11006)).toEqual({status:"closed",left:null});
});
it("refuses activation if the new limit schema has not been installed",async()=>{
 const old=await createDb(["20261229110000_messe_preischeck_50.sql"]);
 try {
  await expect(old.db.exec(readFileSync("supabase/nachholen/messe-preischeck-nycs-freigeben.sql","utf8"))).rejects.toThrow(/50-Scan-Limit-Migration fehlt/);
 } finally { await old.db.close(); }
},120000);
