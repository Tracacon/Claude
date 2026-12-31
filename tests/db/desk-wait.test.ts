import {readFileSync} from 'node:fs';
import {beforeAll,expect,it} from 'vitest';
import {createDb,uid} from './helpers';
let t:Awaited<ReturnType<typeof createDb>>;
const admin=uid(1901),team=uid(1902),member=uid(1903),other=uid(1904),event=uid(1905);
const codeA='A123456789ABCDEF12345678',codeB='B123456789ABCDEF12345678',codeC='C123456789ABCDEF12345678',codeD='D123456789ABCDEF12345678';
type R=Record<string,unknown>;
const rpc=async(who:string|null,sql:string,args:unknown[]=[]) => (await t.as<{r:R}>(who,`select public.${sql} as r`,args)).rows[0].r;
const issue=(who:string,code:string,req=crypto.randomUUID(),rehearsal=false)=>rpc(who,`desk_wait_issue($1,${rehearsal},$2,$3,3)`,[event,req,code]);
const status=(who:string|null,code:string|null,action='read',rehearsal=false)=>rpc(who,`desk_wait_status($1,${rehearsal},$2,$3)`,[event,code,action]);
const desk=(action:string,rehearsal=false)=>rpc(admin,`pos_desk_action($1,${rehearsal},$2,null,null)`,[event,action]);
beforeAll(async()=>{
 t=await createDb();
 for(const [id,n] of [[admin,'Chef'],[team,'Team'],[member,'Member'],[other,'Other']]) await t.member(id,n);
 await t.db.query("update public.profiles set role='admin' where id=$1",[admin]);await t.db.query("update public.profiles set role='team' where id=$1",[team]);
 await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values ($1,1905,'Messe',now()-interval '1 hour',now()+interval '5 hours',true)",[event]);
 await rpc(admin,'pos_set_prices($1,$2::jsonb)',[event,JSON.stringify([{key:'regular',label:'Regulär',from:'00:00',items:[{key:'adult',label:'Erwachsene',age:'18+',cents:1490}]}])]);await rpc(admin,'pos_confirm_prices($1)',[event]);await rpc(admin,'pos_set_control($1,true)',[event]);
 await desk('open');await desk('open',true);
 await t.db.query("insert into public.entry_queues(event_id,rehearsal,desk,closed) values($1,false,false,false) on conflict(event_id,rehearsal,desk) do update set closed=false,stop_until=null",[event]);
});
it('off by default; only admin live; no public row access, rehearsal separate',async()=>{
 expect(await issue(admin,codeA)).toEqual({error:'disabled'});
 await expect(issue(team,codeA)).rejects.toThrow(/forbidden/);
 await expect(t.as(null,'select * from public.desk_wait_claims')).rejects.toThrow(/permission denied/);
 expect(await issue(team,codeA,crypto.randomUUID(),true)).toMatchObject({ok:true,number:1});
 expect(await status(null,codeA,'read',true)).toEqual({error:'disabled'});
 expect(await rpc(admin,'desk_wait_set_enabled($1,true)',[event])).toBe(true);
 expect(await status(null,codeA)).toEqual({error:'invalid'});
});
it('stable group claim, private codes, only own cancellation and skips cancelled before call',async()=>{
 const req=crypto.randomUUID();expect(await issue(admin,codeA,req)).toMatchObject({ok:true,number:1});
 expect(await issue(admin,codeA,req)).toMatchObject({ok:true,number:1});
 expect(await issue(admin,codeB,req)).toEqual({error:'stale'});
 expect(await issue(admin,codeB)).toMatchObject({ok:true,number:2});
 expect(await issue(admin,codeC)).toMatchObject({ok:true,number:3});
 const a=await status(null,codeA);expect(a).toMatchObject({number:1,persons:3,status:'waiting',ahead:0});expect(a).not.toHaveProperty('code_hash');expect(await status(null,'123')).toEqual({error:'invalid'});
 expect(await status(member,codeA,'bind')).toMatchObject({notify:true});
 expect(await status(other,codeA,'cancel')).toEqual({error:'invalid'});expect(await status(null,codeA,'cancel')).toEqual({error:'invalid'});
 expect(await status(member,codeA,'cancel')).toMatchObject({status:'cancelled'});
 expect(await status(member,null,'cancel')).toMatchObject({status:'cancelled'});
 expect(await status(null,codeA,'cancel')).toEqual({error:'invalid'});
 expect(await status(null,codeB)).toMatchObject({ahead:0});
 expect(await rpc(admin,'desk_wait_summary($1,false)',[event])).toMatchObject({groups:2,persons:6});
 await expect(rpc(other,'desk_wait_summary($1,false)',[event])).rejects.toThrow(/forbidden/);
 expect(await rpc(admin,'desk_wait_warn($1,false)',[event])).toMatchObject({ok:true,number:2});
 expect(await status(null,codeB)).toMatchObject({status:'soon'});
 expect(await desk('next')).toMatchObject({ok:true,number:2});
 expect(await status(null,codeB,'cancel')).toEqual({error:'already_called'});
 expect(await rpc(admin,'pos_cash_open($1,false,2)',[event])).toMatchObject({ok:true,next:3});
 expect(await status(null,codeB)).toMatchObject({status:'finished'});
 expect(await status(null,codeC)).toMatchObject({status:'called'});
 const q=(await t.db.query('select admitted,missed from public.entry_queues where event_id=$1 and not rehearsal and desk',[event])).rows[0];expect(q).toEqual({admitted:0,missed:0});
 expect((await t.db.query('select count(*)::int as n from public.pos_sales where event_id=$1',[event])).rows[0]).toEqual({n:0});
});
it('push service only, one short-lived call, cancelled group never gets push; rehearsal reset removes claims',async()=>{
 expect(await status(member,codeC,'bind')).toMatchObject({notify:true});
 await expect(rpc(other,'desk_wait_push_claim($1)',[event])).rejects.toThrow(/permission denied/);
 await t.db.exec('set role service_role');try{
 const first=(await t.db.query<{r:unknown[]}>('select public.desk_wait_push_claim($1) r',[event])).rows[0].r;expect(first).toEqual([{owner:member,number:3,kind:'called'}]);
 expect((await t.db.query<{r:unknown[]}>('select public.desk_wait_push_claim($1) r',[event])).rows[0].r).toEqual([]);
 }finally{await t.db.exec('reset role')}
 // A second visitor's private QR binds only that account; their call never targets the first account.
 expect(await issue(admin,codeD)).toMatchObject({ok:true,number:4});
 expect(await status(other,codeD)).toMatchObject({number:4,notify:false});
 expect(await status(other,codeD,'bind')).toMatchObject({number:4,notify:true});
 expect(await status(other,null)).toMatchObject({number:4,notify:true});
 expect(await status(member,codeD)).toEqual({error:'invalid'});
 expect(await rpc(admin,'pos_cash_open($1,false,3)',[event])).toMatchObject({ok:true,next:4});
 await t.db.exec('set role service_role');try{
  expect((await t.db.query<{r:unknown[]}>('select public.desk_wait_push_claim($1) r',[event])).rows[0].r).toEqual([{owner:other,number:4,kind:'called'}]);
 }finally{await t.db.exec('reset role')}
 await rpc(team,'pos_reset_rehearsal($1)',[event]);expect(await status(team,codeA,'read',true)).toEqual({error:'invalid'});
 await t.db.exec(readFileSync(new URL('../../supabase/migrations/20270101000000_tageskasse_warteplatz.sql',import.meta.url),'utf8'));
 expect(await status(member,codeC)).toMatchObject({number:3,status:'finished'});
 await t.db.query("update public.events set starts_at=now()-interval '6 hours',ends_at=now()-interval '2 hours' where id=$1",[event]);
 expect(await status(member,codeC)).toEqual({error:'disabled'});
 expect((await t.db.query('select public.desk_wait_purge_expired() as n')).rows[0]).toEqual({n:4});
 expect((await t.db.query('select missed_at_call from public.entry_numbers where event_id=$1 and not rehearsal and desk and number=1',[event])).rows[0]).not.toEqual({missed_at_call:null});
});
