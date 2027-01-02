import {afterAll,beforeAll,expect,it} from "vitest";
import {PGlite} from "@electric-sql/pglite";
import {readFileSync} from "node:fs";
import {join} from "node:path";
const NYCS="c770cd6b-d38a-4269-ab29-d157e2c71f03";
const OTHER="10000000-0000-4000-8000-000000000001";
const USER="10000000-0000-4000-8000-000000000002";
const STAFF="10000000-0000-4000-8000-000000000003";
const ADMIN="10000000-0000-4000-8000-000000000004";
const ITEM="10000000-0000-4000-8000-000000000005";
const REQUEST="10000000-0000-4000-8000-000000000006";
const OPEN="2027-01-03T09:00:00Z";
const END="2027-01-03T17:00:00Z";
let db:PGlite;
const migrationDir=join(__dirname,"..","..","supabase","migrations");
beforeAll(async()=>{
 db=new PGlite();
 await db.exec(`create role anon;create role authenticated;
 create schema auth;create table auth.users(id uuid primary key,email_confirmed_at timestamptz);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema auth to authenticated,anon;
 create table public.profiles(id uuid primary key,role text,nickname text);
 create table public.events(id uuid primary key,published boolean,ends_at timestamptz);
 create table public.catering_config(event_id uuid primary key,enabled boolean,wait_minutes integer);
 create table public.catering_staff(event_id uuid,user_id uuid);
 create table public.catering_menu(id uuid,event_id uuid,name text,category text,price_cents integer,available boolean,description text,photo_path text);
 create table public.catering_orders(id uuid primary key default gen_random_uuid(),event_id uuid,user_id uuid,request_id uuid,stand_nr int,items jsonb,total_cents int,status text default 'requested',created_at timestamptz default now(),updated_at timestamptz default now());
 create function public.is_admin() returns boolean language sql stable as $$ select auth.uid()='${ADMIN}'::uuid $$;
 create function public._catering_dealer(p_event uuid) returns boolean language sql stable as $$ select auth.uid()='${USER}'::uuid $$;
 create function public._catering_staff(p_event uuid) returns boolean language sql stable as $$ select public.is_admin() or auth.uid()='${STAFF}'::uuid $$;
 create function public._catering_stands(p_event uuid,p_user uuid) returns table(stand_nr int) language sql stable as $$ select 7 where p_user='${USER}'::uuid $$;
 insert into public.events values('${NYCS}',true,'${END}'),('${OTHER}',true,'${END}');
 insert into public.profiles values('${USER}','member','Dealer'),('${STAFF}','team','Staff'),('${ADMIN}','admin','Admin');
 insert into auth.users values('${USER}',now()),('${STAFF}',now()),('${ADMIN}',now());
 insert into public.catering_menu values('${ITEM}','${NYCS}','Kuchen','snack',250,true,null,null);
 insert into public.catering_menu values(gen_random_uuid(),'${OTHER}','Kuchen','snack',250,true,null,null);`);
 await db.exec(readFileSync(join(migrationDir,"20270102175719_nycs_catering_opening_gate.sql"),"utf8"));
 await db.exec("grant execute on function public.catering_get(uuid,boolean),public.catering_request(uuid,int,uuid,jsonb),public.catering_admin_config(uuid,boolean,int) to authenticated;");
});
afterAll(async()=>{await db?.close();});
async function as<T>(user:string,sql:string,params:unknown[]=[]){
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user]);
 await db.exec("set role authenticated");
 try{return (await db.query<T>(sql,params)).rows;}finally{await db.exec("reset role");}
}
const config=(event:string,enabled:boolean,wait:number|null)=>as(ADMIN,"select public.catering_admin_config($1,$2,$3)",[event,enabled,wait]);
const effective=async(event:string,enabled:boolean,wait:number|null,at:string)=>(await db.query<{r:boolean}>("select public._nycs_catering_effective_at($1,$2,$3,$4) r",[event,enabled,wait,at])).rows[0].r;
const request=()=>as<{r:string}>(USER,"select public.catering_request($1,7,$2,$3) r",[NYCS,REQUEST,JSON.stringify([{id:ITEM,qty:2,price_cents:250}])]);
const menu=()=>as<{r:{enabled:boolean;configured_enabled:boolean;before_opening:boolean;menu:unknown[];wait_minutes:number|null}}>(USER,"select public.catering_get($1,false) r",[NYCS]);
it("reads the menu without order permission and refuses arming without receiving staff",async()=>{
 expect((await menu())[0].r).toMatchObject({enabled:false,configured_enabled:false,menu:[{name:"Kuchen",price_cents:250}]});
 await expect(config(NYCS,true,null)).rejects.toThrow(/setup_missing/);
 await expect(as(USER,"select public.catering_admin_config($1,true,null)",[NYCS])).rejects.toThrow(/forbidden/);
});
it("arms verified staff without an invented wait time and checks 10:00 CET inclusive but not before",async()=>{
 await db.query("insert into public.catering_staff values($1,$2)",[NYCS,STAFF]);
 await config(NYCS,true,null);
 expect(await effective(NYCS,true,null,"2027-01-03T08:59:59Z")).toBe(false);
 expect(await effective(NYCS,true,null,OPEN)).toBe(true);
 expect(await effective(NYCS,true,null,END)).toBe(false);
 expect(await effective(NYCS,false,null,OPEN)).toBe(false);
});
it("keeps the production request path closed when its private effective check is false",async()=>{
 // Simulate server's clock below cutoff; do not change the production function.
 await db.exec(`create or replace function public._nycs_catering_effective(p_event uuid,p_configured boolean,p_wait integer) returns boolean language sql stable security definer set search_path='' as $$ select public._nycs_catering_effective_at(p_event,p_configured,p_wait,'2027-01-03T08:59:59Z') $$;`);
 const r=(await menu())[0].r;expect(r.enabled).toBe(false);expect(r.configured_enabled).toBe(true);expect(r.wait_minutes).toBeNull();
 await expect(request()).rejects.toThrow(/closed/);
 expect((await db.query("select count(*) from public.catering_orders")).rows[0]).toMatchObject({count:0});
});
it("automatically permits requests at opening, retains idempotency, and enforces manual stop",async()=>{
 await db.exec(`create or replace function public._nycs_catering_effective(p_event uuid,p_configured boolean,p_wait integer) returns boolean language sql stable security definer set search_path='' as $$ select public._nycs_catering_effective_at(p_event,p_configured,p_wait,'${OPEN}') $$;`);
 expect((await menu())[0].r.enabled).toBe(true);
 const id=(await request())[0].r;expect((await request())[0].r).toBe(id);
 expect((await db.query("select total_cents from public.catering_orders")).rows).toEqual([{total_cents:500}]);
 await config(NYCS,false,null);expect((await menu())[0].r.enabled).toBe(false);
 await expect(as(USER,"select public.catering_request($1,7,gen_random_uuid(),$2)",[NYCS,JSON.stringify([{id:ITEM,qty:1,price_cents:250}])])).rejects.toThrow(/closed/);
});
it("fails closed if a receiving staff member is revoked or loses verified account",async()=>{
 await config(NYCS,true,null);
 await db.query("update auth.users set email_confirmed_at=null where id=$1",[STAFF]);
 expect(await effective(NYCS,true,null,OPEN)).toBe(false);
 await db.query("update auth.users set email_confirmed_at=now() where id=$1",[STAFF]);await db.query("delete from public.catering_staff where event_id=$1",[NYCS]);
 expect(await effective(NYCS,true,null,OPEN)).toBe(false);
 await expect(config(NYCS,true,null)).rejects.toThrow(/setup_missing/);
});
it("does not grant access to the private time override or change other event rules",async()=>{
 await expect(as(USER,"select public._nycs_catering_effective_at($1,true,null,$2)",[NYCS,OPEN])).rejects.toThrow();
 expect(await effective(OTHER,true,null,OPEN)).toBe(false);
 expect(await effective(OTHER,true,10,OPEN)).toBe(true);
});
