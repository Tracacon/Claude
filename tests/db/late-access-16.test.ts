import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { createDb, uid } from "./helpers";
import { DAS_K_EVENT } from "../../src/lib/hall-guest";
import { HOMEPAGE_PRICES } from "../../src/lib/kasse";

const migration = "20270101070000_late_access_16.sql";

it("adds only the NYCS 16h tariff and schedule without losing config or changing 14h", async () => {
  const t = await createDb([migration]);
  const admin = uid(5011), team = uid(5012), other = uid(5013);
  const event = DAS_K_EVENT;
  await t.member(admin,"LateAdmin");
  await t.member(team,"LateTeam");
  await t.db.query("update public.profiles set role='admin' where id=$1",[admin]);
  await t.db.query("update public.profiles set role='team' where id=$1",[team]);
  await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values ($1,5011,'New Year',now(),now()+interval '8 hours',true),($2,5012,'Other',now(),now()+interval '8 hours',true)",[event,other]);
  const q = async (who:string|null, fn:string, id:string, args:unknown[] = []) => (await t.as<{r:unknown}>(who,"select public."+fn+" as r",[id,...args])).rows[0].r;
  for (const id of [event, other]) {
    expect(await q(admin,"entry_times_save($1,'10:00','11:00','14:00','18:00')",id)).toMatchObject({times:{late:"14:00"}});
    expect(await q(admin,"pos_set_prices($1,$2::jsonb)",id,[JSON.stringify(HOMEPAGE_PRICES)])).toEqual({ok:true});
    expect(await q(admin,"pos_confirm_prices($1)",id)).toEqual({ok:true});
  }
  const sql=readFileSync(new URL("../../supabase/migrations/"+migration,import.meta.url),"utf8");
  await t.db.exec(sql);
  await t.db.exec(sql);
  expect(await q(null,"entry_times_get($1)",event)).toEqual({early:"10:00",regular:"11:00",late:"14:00",late16:"16:00",ends:"18:00"});
  expect(await q(null,"entry_times_get($1)",other)).toEqual({early:"10:00",regular:"11:00",late:"14:00",ends:"18:00"});
  expect(await q(team,"pos_state($1,true,'15:59')",event)).toMatchObject({tier:{key:"late"},items:[{cents:790},{cents:490},{cents:100}],pricesConfirmed:true});
  expect(await q(team,"pos_state($1,true,'16:00')",event)).toMatchObject({tier:{key:"late16"},items:[{cents:490},{cents:490},{cents:100}],pricesConfirmed:true});
  expect(await q(team,"pos_state($1,true,'16:00')",other)).toMatchObject({tier:{key:"late"},items:[{cents:790},{cents:490},{cents:100}],pricesConfirmed:true});
  expect(await q(team,"entry_times_save($1,'10:00','11:00','14:00','18:00')",event)).toMatchObject({times:{late16:"16:00"}});
  const v2="entry_times_save_v2($1,'10:00','11:00','14:00','16:00','18:00')";
  await expect(q(team,v2,event)).rejects.toThrow(/forbidden/);
  await expect(q(null,v2,event)).rejects.toThrow();
  expect(await q(admin,v2,other)).toEqual({error:"order"});
  expect(await q(admin,"entry_times_save_v2($1,'10:00','11:00','14:00','14:00','18:00')",event)).toEqual({error:"order"});
  expect(await q(admin,v2,event)).toMatchObject({times:{late16:"16:00"}});
  await t.db.close();
}, 30000);
