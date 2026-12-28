import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";
import { readFileSync } from "node:fs";
let t: Awaited<ReturnType<typeof createDb>>;
const eid = uid(9871), code = "a".repeat(64), guest = (i: number)=>i.toString(16).padStart(64,"0");
const rpc = async <T>(sql: string, args: unknown[]=[]) => (await t.db.query<{v:T}>(sql,args)).rows[0]?.v;
const claim = (g: number, a: number) => rpc<string>("select public.claim_messe_scan($1,$2,$3) as v", [eid, guest(g), uid(a)]);
const ai = (g:number,a:number,c=2)=>rpc<boolean>("select public.claim_messe_scan_ai($1,$2,$3,$4) as v",[eid,guest(g),uid(a),c]);
beforeAll(async()=>{
  t=await createDb();
  await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values($1,99871,'Synthetic fair',now()-interval '1 hour',now()+interval '1 hour',true)",[eid]);
  await t.db.query("insert into public.messe_scan_events(event_id,code_hash,opens_at,closes_at) values($1,$2,now()-interval '1 hour',now()+interval '1 hour')",[eid,code]);
},120000);
afterAll(async()=>{ await t?.db.close(); });
describe("Messe-Preischeck – isolierte Datenbank",()=>{
  it("standardmäßig aus, unbekannter Code und direkte Aufrufe ohne Freigabe abgelehnt",async()=>{
    expect(await rpc("select public.messe_scan_access($1) as v",[code])).toBeNull();
    expect(await claim(1,1)).toBe("closed");
    await t.db.query("update public.messe_scan_events set enabled=true where event_id=$1",[eid]);
    expect(await rpc("select public.messe_scan_access($1) as v",["b".repeat(64)])).toBeNull();
    expect(await rpc('select public.messe_scan_access($1) as v',[code])).toMatchObject({event_id:eid});
  });
  it("500 virtuelle Besucher mit identischer logischer Netzumgebung – alle zugelassen, Fallback sicher gedeckelt",async()=>{
    // Promise.all submits all claims together; PGlite serializes its connection, not a production concurrency benchmark.
    const result=await Promise.all(Array.from({length:500},(_,i)=>claim(i+1,i+1000)));
    expect(result.filter(v=>v==="ok")).toHaveLength(500);
    const fallback=await Promise.all(Array.from({length:500},(_,i)=>ai(i+1,i+1000)));
    expect(fallback.filter(Boolean)).toHaveLength(120);
    expect(await rpc("select ai_calls as v from public.messe_scan_events where event_id=$1",[eid])).toBe(240);
    expect(await ai(1,1000)).toBe(false); // reserve only once
    await t.db.query("update public.messe_scan_attempts set created_at=now() where event_id=$1 and guest_hash=$2",[eid,guest(1)]);
    expect(await claim(1,2000)).toBe("busy"); // same browser burst
    expect(await claim(999,1000)).toBe("busy"); // same attempt cannot replay
    await t.db.query("update public.messe_scan_attempts set created_at=now()-interval '3 seconds' where event_id=$1",[eid]);
    const extra=await Promise.all(Array.from({length:101},(_,i)=>claim(i+501,i+2000)));
    expect(extra.filter(v=>v==="ok")).toHaveLength(100);
    expect(extra.filter(v=>v==="busy")).toHaveLength(1);
  },120000);
  it("rollierende Minute und Event-Gesamtlimit, keine Abbuchung von Gastkontingent",async()=>{
    await t.db.query("update public.messe_scan_attempts set created_at=now()-interval '61 seconds',ai_at=case when ai_at is not null then now()-interval '61 seconds' end where event_id=$1",[eid]);
    expect(await claim(1,3000)).toBe("ok");
    expect(await ai(2,3000)).toBe(false); // wrong guest cannot reserve this attempt
    expect(await ai(1,3000)).toBe(true);
    expect(await ai(1,3000)).toBe(false);
    expect(await rpc("select public.guest_scans_left($1) as v",[guest(1)])).toBe(10);
    await t.db.query("update public.messe_scan_events set scan_max=scans, ai_max=ai_calls where event_id=$1",[eid]);
    expect(await claim(10,3001)).toBe("full");
    expect(await ai(500,1499)).toBe(false);
  });
  it("abgelaufen, nicht veröffentlicht, gesperrt und anonym nicht direkt aufrufbar; Migration idempotent",async()=>{
    for (const sql of ["select * from public.messe_scan_events", `select public.messe_scan_access('${code}')`, `select public.claim_messe_scan('${eid}','${guest(2)}','${uid(9000)}')`]) {
      await expect(t.as(null,sql)).rejects.toThrow(/permission denied/);
    }
    await t.db.query("update public.events set published=false where id=$1",[eid]);
    expect(await claim(1,4500)).toBe("closed");
    await t.db.query("update public.events set published=true where id=$1",[eid]);
    await t.db.query("update public.messe_scan_events set opens_at=now()-interval '3 hours', closes_at=now()-interval '1 hour' where event_id=$1",[eid]);
    expect(await rpc("select public.messe_scan_access($1) as v",[code])).toBeNull();
    expect(await claim(1,4500)).toBe("closed");
    await t.db.exec(readFileSync("supabase/migrations/20261229090000_messe_preischeck.sql","utf8"));
    expect(await rpc("select scans as v from public.messe_scan_events where event_id=$1",[eid])).toBe(601);
  });
  it("NYCS-Aktivierung meldet fehlendes Event statt stiller Erfolgsanzeige und erhält Zähler",async()=>{
    const activation=readFileSync("supabase/nachholen/messe-preischeck-nycs-freigeben.sql","utf8");
    await expect(t.db.exec(activation)).rejects.toThrow(/New Year Cardshow fehlt/);
    const id="c770cd6b-d38a-4269-ab29-d157e2c71f03";
    await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values($1,99872,'Synthetic NYCS','2027-01-03T09:00:00Z','2027-01-03T17:00:00Z',true)",[id]);
    await t.db.exec(activation);
    await t.db.query("update public.messe_scan_events set scans=7, ai_calls=2 where event_id=$1",[id]);
    await t.db.exec(activation);
    expect(await rpc("select scans as v from public.messe_scan_events where event_id=$1",[id])).toBe(7);
    await t.db.query("update public.messe_scan_events set code_hash=$2 where event_id=$1",[id,"d".repeat(64)]);
    await expect(t.db.exec(activation)).rejects.toThrow(/Abweichender Messe-QR/);
    expect(await rpc("select scans as v from public.messe_scan_events where event_id=$1",[id])).toBe(7);
  });

});
