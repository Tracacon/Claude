import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createDb, uid } from './helpers';
const read=(path:string)=>readFileSync(path,'utf8');
it('WLAN + Catering Nachhol-SQL entspricht exakt beiden Migrationen und bewahrt bestehende Einstellungen', async()=>{
 const wifi=read('supabase/migrations/20270101090000_event_wifi.sql');
 const catering=read('supabase/migrations/20270101100000_catering.sql').replace("\nbegin;\nset local lock_timeout = '5s';\n",'\n').trimEnd().replace(/commit;$/,'').trimEnd();
 const combined=read('supabase/nachholen/nycs-wlan-catering.sql');
 expect(combined).toContain(`${wifi.trimEnd()}\n\n${catering}\n\ncommit;`);
 const t=await createDb();
 try {
   const event=uid(9981),admin=uid(9982);
   await t.member(admin,'CombinedWifiAdmin');
   await t.db.query("update public.profiles set role='admin' where id=$1",[admin]);
   await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values ($1,9981,'Messe',now(),now()+interval '6 hours',true)",[event]);
   await t.db.query("insert into public.event_wifi(event_id,audience,ssid,password,enabled,available_from,available_until) values ($1,'team','Testnet','',false,now(),now()+interval '1 hour')",[event]);
   await t.db.query("insert into public.catering_config(event_id,enabled,wait_minutes) values ($1,false,25)",[event]);
   await t.db.exec(combined); await t.db.exec(combined);
   expect((await t.db.query('select ssid,enabled from public.event_wifi where event_id=$1',[event])).rows).toEqual([{ssid:'Testnet',enabled:false}]);
   expect((await t.db.query('select enabled,wait_minutes from public.catering_config where event_id=$1',[event])).rows).toEqual([{enabled:false,wait_minutes:25}]);
   expect((await t.db.query('select count(*)::int as n from public.catering_menu where event_id=$1',[event])).rows).toEqual([{n:0}]);
 } finally { await t.db.close(); }
});
it('Messebetrieb-Sammeldatei aktiviert nur den ausdrücklich gewählten 50er-Preischeck zeitlich begrenzt, behält Zähler und lässt WLAN/Catering deaktiviert', async()=>{
 const t=await createDb();
 try {
  const event='c770cd6b-d38a-4269-ab29-d157e2c71f03';
  await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values ($1,9982,'NYCS','2027-01-03T10:00:00+01:00','2027-01-03T18:00:00+01:00',true)",[event]);
  const sql=read('supabase/nachholen/nycs-messebetrieb-komplett.sql');
  expect(sql).toContain(read('supabase/nachholen/messe-preischeck-nycs-freigeben.sql').split('-- Not-Aus (nur bei Bedarf, einzeln ausführen):')[0].trimEnd());
  await t.db.exec(sql);
  expect((await t.db.query('select enabled,scan_max,ai_max from public.messe_scan_events where event_id=$1',[event])).rows).toEqual([{enabled:true,scan_max:25000,ai_max:20000}]);
  await t.db.query('update public.messe_scan_events set scans=7,ai_calls=2 where event_id=$1',[event]);
  await t.db.exec(sql);
  expect((await t.db.query('select scans,ai_calls from public.messe_scan_events where event_id=$1',[event])).rows).toEqual([{scans:7,ai_calls:2}]);
  expect((await t.db.query('select count(*)::int as n from public.event_wifi where event_id=$1',[event])).rows).toEqual([{n:0}]);
  expect((await t.db.query('select count(*)::int as n from public.catering_config where event_id=$1',[event])).rows).toEqual([{n:0}]);
 } finally { await t.db.close(); }
});
