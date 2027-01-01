import {beforeAll,expect,it} from 'vitest';
import {createDb,uid} from './helpers';
let t:Awaited<ReturnType<typeof createDb>>;
const admin=uid(2051),team=uid(2052),member=uid(2053),other=uid(2054),event=uid(2055);
const A='A123456789ABCDEF12345678',B='B123456789ABCDEF12345678',C='C123456789ABCDEF12345678',D='D123456789ABCDEF12345678',E='E123456789ABCDEF12345678',F='F123456789ABCDEF12345678';
type R=Record<string,unknown>;
const rpc=async(who:string|null,sql:string,args:unknown[]=[]) => (await t.as<{r:R}>(who,`select public.${sql} as r`,args)).rows[0].r;
const issue=(code:string,req=crypto.randomUUID(),count=2)=>rpc(admin,'entry_wait_issue($1,false,$2,$3,$4)',[event,req,code,count]);
const redeem=(who:string|null,code:string,priv:string)=>rpc(who,'entry_wait_redeem($1,false,$2,$3)',[event,code,priv]);
const status=(who:string|null,source:string,code:string|null,action='read')=>rpc(who,'entry_wait_status($1,false,$2,$3,$4)',[event,source,code,action]);
const gate=(action:string,value:number|null,rev:number,first=0)=>rpc(admin,'entry_command_v3($1,false,$2,$3,$4,null,$5,false)',[event,action,value,rev,first]);
const rev=async()=>Number((await t.db.query<{revision:number}>('select revision from public.entry_queues where event_id=$1 and not rehearsal and not desk',[event])).rows[0].revision);
beforeAll(async()=>{t=await createDb();for(const [id,n] of [[admin,'Chef'],[team,'Team'],[member,'Member'],[other,'Other']])await t.member(id,n);await t.db.query("update public.profiles set role='admin' where id=$1",[admin]);await t.db.query("update public.profiles set role='team' where id=$1",[team]);await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values ($1,2055,'Messe',now()-interval '1 hour',now()+interval '5 hours',true)",[event]);await rpc(admin,'pos_set_prices($1,$2::jsonb)',[event,JSON.stringify([{key:'regular',label:'Regulär',from:'00:00',items:[{key:'adult',label:'Erwachsene',age:'18+',cents:1490}]}])]);await rpc(admin,'pos_confirm_prices($1)',[event]);await rpc(admin,'pos_set_control($1,true)',[event]);await rpc(admin,"pos_desk_action($1,false,'open',null,null)",[event]);await gate('stop',30,0);});
it('standardmäßig aus; echte E-Gruppe in bestehender Pause, einmaliger QR und nur eigenes Konto',async()=>{expect(await issue(A)).toEqual({error:'disabled'});expect(await rpc(admin,'entry_wait_configure($1,true)',[event])).toBe(true);await expect(rpc(team,'entry_wait_issue($1,false,$2,$3,2)',[event,crypto.randomUUID(),A])).rejects.toThrow(/forbidden/);const req=crypto.randomUUID();expect(await issue(A,req)).toMatchObject({ok:true,from:1,to:2});expect(await issue(A,req)).toMatchObject({ok:true,from:1,to:2});expect(await status(null,'entry',A)).toEqual({error:'invalid'});expect(await redeem(null,A,B)).toEqual({ok:true});expect(await redeem(null,A,B)).toEqual({ok:true});expect(await redeem(null,A,C)).toEqual({error:'claimed'});const mine=await status(member,'entry',B,'bind');expect(mine).toMatchObject({from:1,to:2,status:'paused',notify:true,paid:false});expect(await status(other,'entry',B)).toEqual({error:'invalid'});await expect(rpc(null,'entry_wait_scan($1,false,$2)',[event,mine.scanCode])).rejects.toThrow(/permission denied/);expect(await rpc(team,'entry_wait_scan($1,false,$2)',[event,mine.scanCode])).toMatchObject({status:'paused',ready:0});expect(await rpc(team,'entry_wait_mark_checked($1,false,$2)',[event,mine.scanCode])).toEqual({error:'not_called'});});
it('Kassen-K-Gruppe nach bestätigter Barzahlung übernimmt echte Personenzahl, kein Verkauf/Einlass/Hallenzähler',async()=>{await rpc(admin,'desk_wait_set_enabled($1,true)',[event]);expect(await rpc(admin,'desk_wait_issue_handoff($1,false,$2,$3,3)',[event,crypto.randomUUID(),C])).toMatchObject({number:1});expect(await rpc(other,'desk_wait_redeem($1,false,$2,$3)',[event,C,D])).toEqual({ok:true,number:1});expect(await rpc(other,"desk_wait_status($1,false,$2,'bind')",[event,D])).toMatchObject({notify:true});await rpc(admin,"pos_desk_action($1,false,'next',null,null)",[event]);const paid=await rpc(admin,'entry_wait_cash_paid($1,false,1,2)',[event]);expect(paid).toMatchObject({ok:true,entryFrom:3,entryTo:4});expect(await rpc(admin,'entry_wait_cash_paid($1,false,1,2)',[event])).toMatchObject({ok:true,entryFrom:3,entryTo:4});const entry=await status(other,'desk',D);expect(entry).toMatchObject({from:3,to:4,persons:2,paid:true,deskNumber:1,notify:true,status:'paused'});expect(await status(member,'desk',D)).toEqual({error:'invalid'});expect((await t.db.query<{n:number}>('select count(*)::int n from public.pos_sales where event_id=$1',[event])).rows[0].n).toBe(0);expect((await t.db.query('select admitted,issued from public.entry_queues where event_id=$1 and not desk',[event])).rows[0]).toEqual({admitted:0,issued:4});expect((await t.db.query<{n:number}>('select count(*)::int n from public.entry_hall where event_id=$1',[event])).rows[0].n).toBe(0);});
it('Verkauf mit bereits existierendem E-Bereich und Direkt-Barkauf nicht doppelt, Aufruf/Scan nur Nummern',async()=>{const req=crypto.randomUUID();const sale=await rpc(admin,'pos_sell($1,false,$2,0,$3::jsonb,\'karte\',null,\'regular\')',[event,req,JSON.stringify([{key:'adult',qty:1,cents:1490}])]);const receipt=(sale.sale as {receipt:number}).receipt;expect(await rpc(admin,'entry_issue_many($1,false,1,$2)',[event,req])).toEqual({from:5,to:5});expect(await rpc(admin,'entry_wait_sale_link($1,false,$2)',[event,receipt])).toMatchObject({entryFrom:5,entryTo:5});const directReq=crypto.randomUUID();expect(await rpc(admin,'entry_wait_direct_cash($1,false,$2,$3,1)',[event,directReq,E])).toMatchObject({from:6,to:6});expect(await rpc(admin,'entry_wait_direct_cash($1,false,$2,$3,1)',[event,directReq,E])).toMatchObject({from:6,to:6});expect(await redeem(null,E,F)).toEqual({ok:true});await gate('open',null,await rev());await gate('call',1,await rev());const partial=await status(member,'entry',null);expect(partial).toMatchObject({status:'called',ready:1,persons:2});await gate('call',3,await rev());const m=await status(member,'entry',null);expect(m).toMatchObject({status:'called',ready:2});const x=await status(other,'desk',null);expect(x).toMatchObject({status:'called',ready:2});expect(await rpc(team,'entry_wait_scan($1,false,$2)',[event,m.scanCode])).toMatchObject({ready:2});expect(await rpc(team,'entry_wait_mark_checked($1,false,$2)',[event,m.scanCode])).toMatchObject({checked:true,ready:2,admitted:0});expect(await rpc(team,'entry_wait_mark_checked($1,false,$2)',[event,m.scanCode])).toMatchObject({checked:true,admitted:0});await t.db.exec('set role service_role');try{const pushes=(await t.db.query<{r:unknown[]}>('select public.entry_wait_push_claim($1) r',[event])).rows[0].r;expect(pushes).toEqual([{owner:member,from:1,to:2,desk:false,kind:'called'},{owner:other,from:3,to:4,desk:true,kind:'called'}]);expect((await t.db.query<{r:unknown[]}>('select public.entry_wait_push_claim($1) r',[event])).rows[0].r).toEqual([]);}finally{await t.db.exec('reset role')}expect((await t.db.query('select admitted,issued from public.entry_queues where event_id=$1 and not desk',[event])).rows[0]).toEqual({admitted:0,issued:6});});

it('geschlossener Eingang: Zahlung taucht auf, keine Nummer bis Regie sie zulässt; Reconcile bleibt idempotent',async()=>{await gate('close',null,await rev());const request=crypto.randomUUID();const code='0123456789ABCDEF12345678';await rpc(admin,'desk_wait_issue_handoff($1,false,$2,$3,1)',[event,request,code]);await rpc(admin,"pos_desk_action($1,false,'next',null,null)",[event]);const paid=await rpc(admin,'entry_wait_cash_paid($1,false,2,1)',[event]);expect(paid).toMatchObject({ok:true,entryFrom:null,entryTo:null});const list=await rpc(admin,'entry_wait_summary($1,false)',[event]);expect(list).toEqual(expect.arrayContaining([expect.objectContaining({deskNumber:2,paid:true,status:'paused',from:null})]));expect((await t.db.query<{issued:number}>('select issued from public.entry_queues where event_id=$1 and not desk',[event])).rows[0].issued).toBe(6);await gate('open',null,await rev());expect(await rpc(admin,'entry_wait_reconcile($1,false)',[event])).toBe(1);expect(await rpc(admin,'entry_wait_reconcile($1,false)',[event])).toBe(0);expect(await rpc(admin,'entry_wait_cash_paid($1,false,2,1)',[event])).toMatchObject({entryFrom:7,entryTo:7});});

it('paid E-number admission counts actual passages only, one per E-number, with retries and exits',async()=>{
 const hall=()=>rpc(team,'entry_hall_get($1,false)',[event]);
 // The earlier tests sold 2 persons with K1 and called E3/E4, but no one has entered.
 await rpc(team,'entry_hall_scan($1,false,8)',[event]);
 expect(await hall()).toMatchObject({inside:8,scanned:8,paidWait:0});
 // QR check is NOT a passage; door E-numbers are already handled by Eventim or manual re-entry.
 const paid=await status(other,'desk',null);expect(paid).toMatchObject({paid:true,ready:2});
 expect(await rpc(team,'entry_wait_mark_checked($1,false,$2)',[event,paid.scanCode])).toMatchObject({checked:true});
 expect(await hall()).toMatchObject({inside:8,paidWait:0});
 await gate('admit',1,await rev());expect(await hall()).toMatchObject({inside:8,paidWait:0});
 // One paid visitor goes through, the second is absent. No group-wide admission.
 await gate('admit',3,await rev());expect(await hall()).toMatchObject({inside:9,paidWait:1});
 expect(await gate('admit',3,await rev())).toMatchObject({error:'already_admitted'});
 await gate('miss',4,await rev());expect(await hall()).toMatchObject({inside:9,paidWait:1});
 await gate('unmiss',4,await rev());await gate('admit',4,await rev());
 expect(await hall()).toMatchObject({inside:10,paidWait:2});
 // Capacity change does not erase the paid count; departure and re-entry are manual.
 expect(await rpc(admin,'entry_hall_set($1,false,null,20)',[event])).toMatchObject({inside:10,paidWait:2,correction:0,capacity:20});
 await rpc(team,"entry_hall_tick($1,false,'out',1)",[event]);expect(await hall()).toMatchObject({inside:9,paidWait:2});
 await rpc(team,"entry_hall_tick($1,false,'band',1)",[event]);expect(await hall()).toMatchObject({inside:10,paidWait:2});
 expect(await rpc(team,'entry_hall_scan($1,false,10)',[event])).toMatchObject({inside:12,paidWait:2});
 // No backfill on migration replay; paid admissions remain after waitlist privacy cleanup.
 const {readFileSync}=await import('node:fs');
 await t.db.exec(readFileSync('supabase/migrations/20270101060000_belegung_warteliste.sql','utf8'));
 expect(await hall()).toMatchObject({inside:12,paidWait:2});
 // The linked card sale and direct cash group both have one E-number.
 await gate('call',2,await rev());await gate('admit',5,await rev());await gate('admit',6,await rev());
 expect(await hall()).toMatchObject({inside:14,paidWait:4});
 expect(await rpc(admin,'entry_hall_set($1,false,null,14)',[event])).toMatchObject({inside:14,capacity:14,correction:0});
 expect(await rpc(admin,'entry_staff_status($1,false)',[event])).toMatchObject({occupancy:'full',inside:14,capacity:14,entryMode:'open'});
 // Temporary group expiry must not erase the attendance ledger.
 await t.db.query("delete from public.entry_wait_groups where event_id=$1 and not rehearsal",[event]);
 expect(await hall()).toMatchObject({inside:14,paidWait:4});
 await expect(t.as(member,'select * from public.entry_hall_paid_admissions')).rejects.toThrow();
});

it('counts and resets a rehearsal independently of the live ledger',async()=>{
 const state=async()=>rpc(admin,'entry_status_v3($1,true,true,false)',[event]);
 const probeGate=async(action:string,value:number|null)=>rpc(admin,'entry_command_v3($1,true,$2,$3,$4,null,0,false)',[event,action,value,(await state())?.revision??0]);
 await probeGate('stop',10);
 const r=await rpc(admin,'entry_wait_direct_cash($1,true,$2,$3,2)',[event,crypto.randomUUID(),'D123456789ABCDEF12345678']);
 expect(r).toMatchObject({from:1,to:2});
 await probeGate('open',null);await probeGate('call',2);await probeGate('admit',1);
 expect(await rpc(team,'entry_hall_get($1,true)',[event])).toMatchObject({inside:1,paidWait:1});
 expect(await rpc(team,'entry_hall_get($1,false)',[event])).toMatchObject({inside:14,paidWait:4});
 await rpc(admin,'pos_reset_rehearsal($1)',[event]);
 expect(await rpc(team,'entry_hall_get($1,true)',[event])).toMatchObject({inside:0,paidWait:0});
 expect(await rpc(team,'entry_hall_get($1,false)',[event])).toMatchObject({inside:14,paidWait:4});
});
