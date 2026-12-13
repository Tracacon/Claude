import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const first = uid(7240), next = uid(7241), user = uid(7242), team = uid(7243), other = uid(7244);
const shop = { name:"Hobby Cards", logo_url:"https://www.tracacon.de/web/image/202/160x160", tcgs:["pokemon"],
  products:["graded"], other:null, link_label:"Shop",link_url:"https://example.org/" };
const b = { name:"Interner Name", email:"karten@example.com", partner_id:889, portal_uid:558, portal_reason:"ready", portal_shop:shop };
let seq = 0;
const stamp = () => new Date(Date.now() - 30000 + ++seq * 100).toISOString();
const sync = async (rows: object[], live = true, id = 7331, time = stamp()) => {
  await t.db.exec("set role service_role");
  try {
    const data = JSON.stringify([{odoo_id:id,bookings:rows}]);
    return (await t.db.query<{n:number}>("select public.sync_dealer_portal($1,$2,$3) n",[data,time,live])).rows[0].n;
  } finally { await t.db.exec("reset role"); }
};
const codeAllowed = async (email: string) => {
  await t.db.exec("set role service_role");
  try {
    return (await t.db.query<{ok:boolean}>("select public.dealer_portal_code_allowed($1) ok",[email])).rows[0].ok;
  } finally { await t.db.exec("reset role"); }
};
const read = async (who:string|null, expr:string, args:unknown[] = []) =>
  (await t.as<{v:unknown}>(who,"select public."+expr+" as v",args)).rows[0].v;
const allowed = (who = user, id = first) => read(who,"is_dealer_for($1)",[id]);
const account = async () => (await read(team,"team_dealer_accounts($1)",[first]) as {bookings:object[]}).bookings[0];

beforeAll(async()=>{
  t=await createDb();
  await t.member(user,"Karten");
  await t.member(other,"Andere");
  await t.member(team,"Team");
  await t.db.query("update public.profiles set role='team' where id=$1",[team]);
  await t.db.query(`insert into public.events (id,odoo_id,name,starts_at,ends_at,published,details) values
    ($1,7331,'Test eins',now(),now()+interval '1 day',true,$3),
    ($2,7332,'Test zwei',now(),now()+interval '2 days',true,$3)`,[first,next,JSON.stringify({dealers:[shop]})]);
});
afterAll(async()=>{ await t.db.close(); });

describe("Odoo und Händlerzugang",()=>{
  it("verändert in der Vorschau keine Rechte und kennzeichnet den Treffer im Team",async()=>{
    await sync([b],false);
    expect(await allowed()).toBe(false);
    expect(await read(user,"enter_dealer_portal()")).toBe(false);
    expect(await account()).toMatchObject({portal:"preview",status:null});
    expect(await codeAllowed(b.email)).toBe(false);
    expect(await read(user,"my_dealer_portal()")).toEqual([]);
    await expect(read(user,"sync_dealer_portal('[]',now(),true)")).rejects.toThrow();
    await expect(read(user,"dealer_portal_code_allowed('karten@example.com')")).rejects.toThrow();
    await expect(t.as(other,"select * from public._dealer_portal_candidates")).rejects.toThrow();
    await expect(t.as(user,"select * from public.dealer_portal_links")).rejects.toThrow();
  });

  it("schaltet ohne Antrag genau eine Messe frei und hält Kontakt- und Rechnungsdaten aus der Öffentlichkeit",async()=>{
    await sync([b]);await sync([b]);
    expect(await codeAllowed(b.email)).toBe(true);
    expect(await allowed()).toBe(true);
    expect(await allowed(other)).toBe(false);
    expect(await allowed(user,next)).toBe(false);
    expect(await account()).toMatchObject({status:"approved",portal:"linked"});
    expect(await read(other,"profile_dealer_shop($1)",[user])).toMatchObject({shop_name:shop.name, logo:shop.logo_url});
    for(const fn of ["event_stand_shops","event_stand_infos"]){
      const rows=await read(null,fn+"($1)",[first]);
      expect(rows).toEqual([expect.objectContaining({shop_name:shop.name,logo:shop.logo_url,odoo_partner_id:889})]);
      expect(JSON.stringify(rows)).not.toMatch(/Interner Name|@example|portal_uid|bill_|phone/);
    }
    expect(await read(other,"profile_dealer_overview($1)",[user])).toEqual([expect.objectContaining({shop})]);
    expect(await read(other,"my_dealer_portal()")).toEqual([]);
    expect(await read(user,"dealer_request($1,'X',null)",[first])).toBe("approved");
  });

  it("übernimmt nie private oder dem Termin unbekannte Profildaten und trennt Sichtbarkeit von Zugang",async()=>{
    await sync([{...b,portal_shop:{...shop,name:"Intern",bill_street:"Privat"}}]);
    expect(await allowed()).toBe(true);
    expect(await read(other,"profile_dealer_shop($1)",[user])).toBeNull();
    expect(await read(other,"profile_dealer_events($1)",[user])).toEqual([]);
    expect(await read(other,"event_stand_infos($1)",[first])).toEqual([]);
    expect(await read(user,"my_dealer_portal()")).toEqual([expect.objectContaining({shop:null})]);
  });

  it("behält die Bindung bei Konflikten und entzieht automatische Rechte bei Storno oder abgelaufenen Daten",async()=>{
    await sync([{...b,partner_id:101}]);expect(await allowed()).toBe(false);
    await sync([{...b,portal_uid:102}]);expect(await allowed()).toBe(false);
    await sync([{...b,email:"andere@example.com"}]);expect(await allowed(other)).toBe(false);
    expect(await codeAllowed("andere@example.com")).toBe(false);
    await sync([b]);expect(await allowed()).toBe(true);
    await t.db.query("update auth.users set email_confirmed_at=null where id=$1",[user]);
    expect(await allowed()).toBe(false);
    await t.db.query("update auth.users set email_confirmed_at=now() where id=$1",[user]);
    await t.db.exec("update public.dealer_bookings set portal_read_at=now()-interval '25 hours'");
    expect(await allowed()).toBe(false);
    await sync([b]); const old=stamp(); await sync([]);
    expect(await sync([b],true,7331,old)).toBe(0);
    expect(await allowed()).toBe(false);
  });

  it("nimmt eine ältere Ablehnung ernst und belässt unabhängige Freigaben",async()=>{
    await sync([b]);
    expect(await read(team,"team_dealer_decide($1,$2,false)",[user,first])).toBe("ok");
    await sync([b]);
    expect(await allowed()).toBe(false);
    expect(await account()).toMatchObject({status:"rejected",portal:"rejected"});
    expect(await codeAllowed(b.email)).toBe(false);
    await read(other,"dealer_request($1,'Frei',null)",[next]);
    await read(team,"team_dealer_decide($1,$2,true)",[other,next]);
    await sync([],true,7332);
    expect(await allowed(other,next)).toBe(true);
  });

  it("sendet bei widersprüchlicher Zuordnung oder an ein Teamkonto keinen Händlercode",async()=>{
    const row={...b,email:"frei@example.org",partner_id:500,portal_uid:555};
    await sync([row]);
    await sync([{...row,email:"zweite@example.org"}],true,7332);
    expect(await codeAllowed(row.email)).toBe(false);
    expect(await codeAllowed("zweite@example.org")).toBe(false);
    await sync([],true,7332);
    expect(await codeAllowed(row.email)).toBe(true);
    await sync([{...row,email:"team@example.com"}]);
    expect(await codeAllowed("team@example.com")).toBe(false);
  });

  it("verknüpft auch bei späterer erster Anmeldung und prüft das Konto jedes Mal neu",async()=>{
    const later=uid(7250);
    const row={...b,partner_id:700,portal_uid:455,email:"spaeter@example.com"};
    await sync([row]);
    expect(await codeAllowed(row.email)).toBe(true);
    await t.member(later,"Spaeter");
    expect(await read(later,"enter_dealer_portal()")).toBe(true);
    expect(await allowed(later)).toBe(true);
    await t.db.query("update auth.users set email='neu@example.com' where id=$1",[later]);
    expect(await allowed(later)).toBe(false);
    await sync([],true);
    expect(await read(later,"enter_dealer_portal()")).toBe(false);
    expect(await codeAllowed(row.email)).toBe(false);
  });
});
