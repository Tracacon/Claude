import {beforeAll,afterAll,expect,it} from "vitest";
import {createDb,uid} from "./helpers";
import {readFileSync} from "node:fs";

let t:Awaited<ReturnType<typeof createDb>>;
const [admin,team,dealer,unconfirmed,pending,otherDealer,member,event,other,hidden]=Array.from({length:10},(_,i)=>uid(9500+i));
async function get(who:string|null,ev=event,credentials=true) {
  return (await t.as<{r:unknown}>(who,"select public.event_wifi_read($1,$2) r",[ev,credentials])).rows[0].r;
}
async function configure(who:string|null,audience:string,enabled=true,approved=audience==="guest",ev=event,ssid=audience,from="-1 hour",until="1 hour") {
  return t.as(who,"select public.event_wifi_admin_save($1,$2,$3,$4,$5,$6,now()+$7::interval,now()+$8::interval)",[ev,audience,ssid,"TEST-ONLY-"+audience,enabled,approved,from,until]);
}
beforeAll(async()=>{
  t=await createDb();
  for(const [user,nick] of [[admin,"WifiAdmin"],[team,"WifiTeam"],[dealer,"WifiDealer"],[unconfirmed,"WifiUnconfirmed"],[pending,"WifiPending"],[otherDealer,"WifiOther"],[member,"WifiMember"]]) await t.member(user,nick);
  await t.db.query("update public.profiles set role='admin' where id=$1",[admin]);
  await t.db.query("update public.profiles set role='team' where id=$1",[team]);
  await t.db.query("update auth.users set email_confirmed_at=now() where id<>$1",[unconfirmed]);
  await t.db.query("update auth.users set email_confirmed_at=null where id=$1",[unconfirmed]);
  for(const [i,ev] of [event,other,hidden].entries()) await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values ($1,$2,'WiFi event',now(),now()+interval '6 hours',$3)",[ev,9500+i,ev!==hidden]);
  for(const [user,ev,status] of [[dealer,event,"approved"],[unconfirmed,event,"approved"],[pending,event,"pending"],[otherDealer,other,"approved"]]) await t.db.query("insert into public.dealer_approvals(user_id,event_id,name,status,source) values($1,$2,'Dealer',$3,'request')",[user,ev,status]);
});
afterAll(async()=>{await t.db.close();});
it("defaults empty and only admin can configure or view drafts",async()=>{
  for(const who of [null,member,team,dealer,admin]) expect(await get(who)).toEqual([]);
  for(const who of [null,member,team,dealer]){
    await expect(configure(who,"team")).rejects.toThrow();
    await expect(t.as(who,"select public.event_wifi_admin_read($1)",[event])).rejects.toThrow();
  }
  await expect(configure(admin,"guest",true,false)).rejects.toThrow();
  await configure(admin,"guest",false,false);
  expect(await get(null)).toEqual([]);
  expect((await t.as<{r:unknown[]}>(admin,"select public.event_wifi_admin_read($1) r",[event])).rows[0].r).toMatchObject([{audience:"guest",enabled:false,password:"TEST-ONLY-guest"}]);
});
it("isolates network access by approved, verified dealer and team role",async()=>{
  await configure(admin,"guest");await configure(admin,"team");await configure(admin,"dealer");
  const guest={audience:"guest",ssid:"guest",password:"TEST-ONLY-guest"};
  const dealerNetwork={audience:"dealer",ssid:"dealer",password:"TEST-ONLY-dealer"};
  const teamNetwork={audience:"team",ssid:"team",password:"TEST-ONLY-team"};
  for(const who of [null,member,pending,unconfirmed,otherDealer]) expect(await get(who)).toEqual([guest]);
  expect(await get(team)).toEqual([guest,teamNetwork]);
  expect(await get(dealer)).toEqual([guest,dealerNetwork]);
  expect(await get(admin)).toEqual([guest,dealerNetwork,teamNetwork]);
  expect(await get(admin,event,false)).toEqual([{audience:"guest"},{audience:"dealer"},{audience:"team"}]);
  for (const who of [null,member,team,dealer,admin]) await expect(t.as(who,"select * from public.event_wifi")).rejects.toThrow();
});
it("enforces event, revocation, visibility, time window and disabling; SQL can run twice",async()=>{
  await configure(admin,"dealer",true,false,other);
  expect(await get(dealer,other)).toEqual([]);
  expect(await get(otherDealer,other)).toMatchObject([{audience:"dealer"}]);
  await t.db.query("update public.dealer_approvals set status='rejected' where user_id=$1 and event_id=$2",[dealer,event]);
  expect(await get(dealer)).toMatchObject([{audience:"guest"}]);
  await configure(admin,"guest",true,true,hidden);
  expect(await get(null,hidden)).toEqual([]);
  await configure(admin,"team",true,false,event,"team","1 hour","2 hours");
  expect(await get(team)).toMatchObject([{audience:"guest"}]);
  await configure(admin,"guest",false,false,event,"guest");
  expect(await get(null)).toEqual([]);
  await configure(admin,"dealer",false,false,event,"");
  expect(await get(admin)).toEqual([]);
  await t.db.exec(readFileSync("supabase/migrations/20270101090000_event_wifi.sql","utf8"));
  expect(await get(null)).toEqual([]);
});
