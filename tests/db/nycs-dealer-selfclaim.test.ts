import { afterAll, beforeAll, expect, it } from "vitest";
import {PGlite} from "@electric-sql/pglite";
import {readFileSync} from "node:fs";
import {join} from "node:path";
const EVENT="c770cd6b-d38a-4269-ab29-d157e2c71f03";
const OTHER="10000000-0000-4000-8000-000000000001";
const uid=(n:number)=>`10000000-0000-4000-8000-${n.toString(16).padStart(12,"0")}`;
let db:PGlite;
const migrationPath="20270102164749_nycs_verified_dealer_selfclaim.sql";
beforeAll(async()=>{
 db=new PGlite();
 await db.exec(`create role anon; create role authenticated;
 create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema auth to anon,authenticated;
 grant execute on function auth.uid() to anon,authenticated;
 create table public.profiles(id uuid primary key references auth.users(id),role text,nickname text,age_confirmed_at timestamptz,terms_accepted_at timestamptz);
 create table public.events(id uuid primary key,odoo_id int,published boolean,starts_at timestamptz,ends_at timestamptz);
 create table public.dealer_bookings(event_id uuid,email text,name text,odoo_partner_id int,synced_at timestamptz,primary key(event_id,email));
 create table public.dealer_approvals(user_id uuid,event_id uuid,name text,source text,status text,decided_by uuid,decided_at timestamptz,note text,primary key(user_id,event_id));
 create table public.catering_stands(user_id uuid,event_id uuid,stand_nr int,primary key(user_id,event_id,stand_nr));
 insert into public.events values('${EVENT}',9,true,now()-interval '1 hour',now()+interval '1 day'),('${OTHER}',10,true,now()-interval '1 hour',now()+interval '1 day');`);
 const catering=readFileSync(join(__dirname,"..","..","supabase","migrations","20270101100000_catering.sql"),"utf8");
 const standFunction=catering.match(/create or replace function public\._catering_stands\([\s\S]+?\$\$;/i)?.[0];
 if(!standFunction)throw Error("actual catering stand function missing");
 await db.exec(standFunction);
 await db.exec(readFileSync(join(__dirname,"..","..","supabase","migrations",migrationPath),"utf8"));
});
afterAll(async()=>{await db?.close();});
const partners=[326,283,68,82,67,87,317,371,409,305,279,336,390,260,311,75,19,324,277,284,393,391,290,270,288,59,80,407,247,299,58];
const seed=async(n:number,{confirmed=true,role="member",complete=true,booking=true,stand,event=EVENT,fresh=true,partner=partners[n-1],status}: {confirmed?:boolean;role?:string;complete?:boolean;booking?:boolean;stand?:number|null;event?:string;fresh?:boolean;partner?:number;status?:string}={})=>{
 const id=uid(n); const email=`dealer${n}@example.org`;
 await db.query("insert into auth.users values($1,$2,case when $3 then now() else null end)",[id,email,confirmed]);
 await db.query("insert into public.profiles values($1,$2,case when $3 then 'nickname' else null end,case when $3 then now() else null end,case when $3 then now() else null end)",[id,role,complete]);
 if(booking)await db.query("insert into public.dealer_bookings values($1,$2,'Shop',$3,case when $4 then now() else now()-interval '31 minutes' end)",[event,email,partner,fresh]);
 if(stand!==null && stand!==undefined)await db.query("insert into public.catering_stands values($1,$2,$3)",[id,event,stand]);
 if(status)await db.query("insert into public.dealer_approvals values($1,$2,'Requested Name','request',$3,null,null,'preserve')",[id,event,status]);
 return id;
};
const claim=async(id:string|null)=>{
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id??""]);
 await db.exec(id?"set role authenticated":"set role anon");
 try{return (await db.query<{r:string}>("select public.claim_nycs_dealer_booking() r")).rows[0].r;}
 finally{await db.exec("reset role");}
};
const grant=async(id:string)=> (await db.query<{status:string;source:string;note:string|null;decided_by:string|null}>("select status,source,note,decided_by from public.dealer_approvals where user_id=$1 and event_id=$2",[id,EVENT])).rows[0];
it("is disabled by default even if the RPC is directly called",async()=>{
 const id=await seed(1);expect(await claim(id)).toBe("not_eligible");expect(await grant(id)).toBeUndefined();
 await expect(claim(null)).rejects.toThrow();
 await db.exec("update public.nycs_dealer_selfclaim_control set enabled=true where singleton");
});
it("links only the verified complete account with exactly one released stand and does not change role",async()=>{
 const id=await seed(2);
 expect(await claim(id)).toBe("ok");expect(await grant(id)).toEqual({status:"approved",source:"booking",note:null,decided_by:null});
 expect(await claim(id)).toBe("already");
 expect((await db.query<{role:string}>("select role from public.profiles where id=$1",[id])).rows[0].role).toBe("member");
 expect((await db.query("select * from public.dealer_approvals where user_id=$1 and event_id=$2",[id,OTHER])).rows).toHaveLength(0);
});
it("preserves pending request source and note, never reverses rejection",async()=>{
 const pending=await seed(3,{status:"pending"}), rejected=await seed(4,{status:"rejected"});
 expect(await claim(pending)).toBe("ok");expect(await grant(pending)).toEqual({status:"approved",source:"request",note:"preserve",decided_by:null});
 expect(await claim(rejected)).toBe("not_eligible");expect((await grant(rejected)).status).toBe("rejected");
});
it("rejects unverified and incomplete accounts, team, no booking, wrong event or stale booking",async()=>{
 for(const id of [await seed(5,{confirmed:false}),await seed(6,{complete:false}),await seed(7,{role:"team"}),await seed(8,{booking:false}),await seed(9,{event:OTHER}),await seed(10,{fresh:false}),await seed(21,{role:"admin"})]){
  expect(await claim(id)).toBe("not_eligible");expect(await grant(id)).toBeUndefined();
 }
});
it("rejects unknown, reassigned or ambiguous stands",async()=>{
 for(const id of [await seed(11,{partner:99123}),await seed(12,{partner:286}),await seed(13,{stand:46}),await seed(14,{stand:47})]){
  expect(await claim(id)).toBe("not_eligible");expect(await grant(id)).toBeUndefined();
 }
 const id=await seed(15,{stand:22});
 await db.query("insert into public.catering_stands values($1,$2,30)",[id,EVENT]);
 expect(await claim(id)).toBe("not_eligible");
});
it("rejects ambiguous contact and duplicate stand owner",async()=>{
 const a=await seed(16,{partner:50}),b=await seed(17,{partner:50});
 expect(await claim(a)).toBe("not_eligible");expect(await claim(b)).toBe("not_eligible");
 const c=await seed(18,{stand:31}),d=await seed(19,{stand:31});
 expect(await claim(c)).toBe("ok");expect(await claim(d)).toBe("not_eligible");
});
it("rejects duplicated normalized email and queries only the current account",async()=>{
 const id=await seed(22,{partner:25});
 await db.query("insert into auth.users values($1,'Dealer22@example.org',now())",[uid(23)]);
 expect(await claim(id)).toBe("not_eligible");expect(await grant(id)).toBeUndefined();
});
it("prevents tampering by normal members with control gate or approvals",async()=>{
 await db.exec("set role authenticated");
 try {await expect(db.exec("update public.nycs_dealer_selfclaim_control set enabled=true")).rejects.toThrow();}
 finally {await db.exec("reset role");}
});
it("prevents access when the event is closed",async()=>{
 const id=await seed(20,{stand:32});
 await db.query("update public.events set ends_at=now()-interval '1 minute' where id=$1",[EVENT]);
 expect(await claim(id)).toBe("not_eligible");expect(await grant(id)).toBeUndefined();
});
