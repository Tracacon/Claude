import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const anna = uid(1301), ben = uid(1302), chef = uid(1303), boss = uid(1304), guest = uid(1305), event = uid(1306), old = uid(1307);
type R = Record<string, unknown>;
const rpc = async (who: string | null, sql: string, args: unknown[] = []) => (await t.as<{ r: R }>(who, `select public.${sql} as r`, args)).rows[0].r;
const status = (who = anna, ev = event) => rpc(who, "kasse_access_status($1)", [ev]);
const sell = (who: string, rehearsal: boolean) => rpc(who, `pos_sell($1,${rehearsal},$2,0,$3,'karte',null,'regular')`,
  [event, crypto.randomUUID(), JSON.stringify([{ key: "adult", qty: 1, cents: 1490 }])]);
const notes = async (who: string) => (await rpc(who, "my_notifications(50)")) as unknown as
  { kind: string; read: boolean; actor: { nickname: string }; kasse: { id: string; status: string; code: string | null; event_name: string } | null }[];

beforeAll(async () => {
  t = await createDb();
  for (const [id, n] of [[anna, "Anna"], [ben, "Ben"], [chef, "Chef"], [boss, "Boss"], [guest, "Gast"]]) await t.member(id, n);
  await t.db.query("update public.profiles set role='team' where id = any($1)", [[anna, ben]]);
  await t.db.query("update public.profiles set role='admin' where id = any($1)", [[chef, boss]]);
  await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values ($1,1306,'Messe',now()-interval '1 hour',now()+interval '5 hours',true), ($2,1307,'Vorbei',now()-interval '2 days',now()-interval '1 day',true)", [event, old]);
  expect(await rpc(chef, "pos_set_prices($1,$2::jsonb)", [event, JSON.stringify([{ key: "regular", label: "Regulär", from: "00:00", items: [{ key: "adult", label: "Erwachsene", age: "18+", cents: 1490 }] }])])).toEqual({ ok: true });
  expect(await rpc(chef, "pos_confirm_prices($1)", [event])).toMatchObject({ ok: true });
  expect(await rpc(chef, "pos_set_control($1,true)", [event])).toMatchObject({ ok: true });
  await rpc(chef, "pos_desk_action($1,false,'open',null,null)", [event]);
  await rpc(chef, "pos_desk_action($1,true,'open',null,null)", [event]);
});

it("lässt Teammitglieder nach Bestätigung durch einen Admin ohne Passwort an die echte Tageskasse", async () => {
  expect(await status(chef)).toEqual({ state: "admin" });
  expect(await status()).toEqual({ state: "none" });
  // Ohne Freigabe: echter Verkauf abgelehnt, Probe geht
  await expect(sell(anna, false)).rejects.toThrow(/kasse_locked/);
  expect(await sell(anna, true)).toMatchObject({ sale: { receipt: 1 } });
  expect(await sell(chef, false)).toMatchObject({ sale: { receipt: 1 } });

  // Anfrage: beide Admins bekommen eine Benachrichtigung
  expect(await rpc(anna, "kasse_access_request($1)", [event])).toMatchObject({ state: "pending" });
  expect(await rpc(anna, "kasse_access_request($1)", [event])).toMatchObject({ state: "pending" });
  const [req] = (await notes(chef)).filter((n) => n.kind === "kasse_request");
  expect(req).toMatchObject({ read: false, actor: { nickname: "Anna" }, kasse: { status: "pending", code: null, event_name: "Messe" } });
  expect((await notes(boss)).filter((n) => n.kind === "kasse_request")).toHaveLength(1);

  // Nur Admins entscheiden; bestätigt = sofort freigegeben, ohne Passwort, ohne Admin-Rechte
  await expect(rpc(ben, "kasse_access_decide($1,true)", [req.kasse!.id])).rejects.toThrow(/forbidden/);
  expect(await rpc(chef, "kasse_access_decide($1,true)", [req.kasse!.id])).toMatchObject({ status: "unlocked", code: null, nickname: "Anna" });
  expect(await rpc(boss, "kasse_access_decide($1,false)", [req.kasse!.id])).toMatchObject({ status: "unlocked", already: true });
  expect((await notes(boss)).find((n) => n.kind === "kasse_request")).toMatchObject({ read: true, kasse: { status: "unlocked" } });
  expect((await notes(anna)).find((n) => n.kind === "kasse_answer")).toMatchObject({ actor: { nickname: "Chef" }, kasse: { status: "unlocked", code: null } });
  expect(await status()).toEqual({ state: "unlocked" });
  expect(await sell(anna, false)).toMatchObject({ sale: { receipt: 2 } });
  expect((await t.db.query("select role from public.profiles where id=$1", [anna])).rows[0]).toEqual({ role: "team" });
  await expect(rpc(anna, "pos_set_control($1,false)", [event])).rejects.toThrow();

  // Bleibt freigegeben, auch Stunden später, bis sie verlässt
  await t.db.query("update public.kasse_access set unlocked_at = now() - interval '6 hours' where user_id=$1 and status='unlocked'", [anna]);
  expect(await status()).toEqual({ state: "unlocked" });
  expect(await rpc(anna, "kasse_access_leave($1)", [event])).toEqual({ state: "none" });
  await expect(sell(anna, false)).rejects.toThrow(/kasse_locked/);

  // Neu anfragen, bestätigen, dann selbst verlassen
  await rpc(anna, "kasse_access_request($1)", [event]);
  const id2 = (await t.db.query<{ id: string }>("select id from public.kasse_access where user_id=$1 and status='pending'", [anna])).rows[0].id;
  await rpc(boss, "kasse_access_decide($1,true)", [id2]);
  expect(await status()).toEqual({ state: "unlocked" });
  expect(await rpc(anna, "kasse_access_leave($1)", [event])).toEqual({ state: "none" });
  expect(await status()).toEqual({ state: "none" });
  await expect(sell(anna, false)).rejects.toThrow(/kasse_locked/);
  const log = (await t.db.query<{ action: string; user_name: string }>("select action, user_name from public.staff_log where event_id=$1 and action like 'access_%' order by id", [event])).rows;
  expect(log.map((l) => `${l.action}:${l.user_name}`)).toEqual([
    "access_request:Anna", "access_approve:Chef", "access_end:Anna", "access_request:Anna", "access_approve:Boss", "access_end:Anna"]);
});

it("lehnt ab, beendet beim Abmelden und gilt nur bis 4 Stunden nach Ende", async () => {
  await rpc(ben, "kasse_access_request($1)", [event]);
  const id = (await t.db.query<{ id: string }>("select id from public.kasse_access where user_id=$1 and status='pending'", [ben])).rows[0].id;
  expect(await rpc(chef, "kasse_access_decide($1,false)", [id])).toMatchObject({ status: "denied", code: null });
  expect(await status(ben)).toMatchObject({ state: "denied" });
  expect((await notes(ben)).find((n) => n.kind === "kasse_answer")).toMatchObject({ kasse: { status: "denied" } });
  // Neu anfragen geht; Abmelden (alle Events) beendet die Freigabe
  await rpc(ben, "kasse_access_request($1)", [event]);
  const id2 = (await t.db.query<{ id: string }>("select id from public.kasse_access where user_id=$1 and status='pending'", [ben])).rows[0].id;
  await rpc(chef, "kasse_access_decide($1,true)", [id2]);
  expect(await status(ben)).toEqual({ state: "unlocked" });
  expect(await rpc(ben, "kasse_access_leave(null)", [])).toEqual({ state: "none" });
  expect(await status(ben)).toEqual({ state: "none" });
  // Das alte Einmal-Passwort gibt es nicht mehr
  expect(await rpc(ben, "kasse_access_unlock($1,'123456')", [event])).toEqual({ state: "none" });
  // Vergangenes Event: keine Anfrage, Gäste gar nicht
  expect(await rpc(ben, "kasse_access_request($1)", [old])).toEqual({ error: "inactive" });
  await expect(rpc(guest, "kasse_access_request($1)", [event])).rejects.toThrow(/forbidden/);
  await expect(rpc(null, "kasse_access_status($1)", [event])).rejects.toThrow(/permission denied/);
  // Freigabe gilt nur bis 4 Stunden nach Ende
  await rpc(anna, "kasse_access_request($1)", [event]);
  const id3 = (await t.db.query<{ id: string }>("select id from public.kasse_access where user_id=$1 and status='pending'", [anna])).rows[0].id;
  await rpc(chef, "kasse_access_decide($1,true)", [id3]);
  await t.db.query("update public.events set starts_at = now() - interval '7 hours', ends_at = now() - interval '5 hours' where id=$1", [event]);
  expect(await status()).toEqual({ state: "none" });
  await t.db.query("update public.events set ends_at = now() + interval '5 hours', starts_at = now() - interval '1 hour' where id=$1", [event]);
});

it("dürfen beide zweimal laufen", async () => {
  await rpc(anna, "kasse_access_request($1)", [event]);
  const id = (await t.db.query<{ id: string }>("select id from public.kasse_access where user_id=$1 and status='pending'", [anna])).rows[0].id;
  await rpc(chef, "kasse_access_decide($1,true)", [id]);
  for (const f of ["20261226090000_kasse_zugang.sql", "20261226120000_kasse_zugang_ohne_passwort.sql"])
    await t.db.exec(readFileSync(new URL(`../../supabase/migrations/${f}`, import.meta.url), "utf8"));
  expect(await status()).toEqual({ state: "unlocked" });
});
