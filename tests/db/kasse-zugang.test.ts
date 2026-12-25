import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const anna = uid(1301), ben = uid(1302), chef = uid(1303), boss = uid(1304), guest = uid(1305), event = uid(1306), old = uid(1307);
type R = Record<string, unknown>;
const rpc = async (who: string | null, sql: string, args: unknown[] = []) => (await t.as<{ r: R }>(who, `select public.${sql} as r`, args)).rows[0].r;
const status = (who = anna, ev = event) => rpc(who, "kasse_access_status($1)", [ev]);
const sell = (who: string, rehearsal: boolean) => rpc(who, `pos_sell($1,${rehearsal},$2,0,$3,'bar',null,'regular')`,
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

it("lässt Teammitglieder erst nach Freigabe und Einmal-Passwort an die echte Tageskasse", async () => {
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
  expect((await t.db.query("select 1 from public.kasse_access where user_id=$1", [anna])).rows).toHaveLength(1);

  // Nur Admins entscheiden
  await expect(rpc(ben, "kasse_access_decide($1,true)", [req.kasse!.id])).rejects.toThrow(/forbidden/);
  const ok = await rpc(chef, "kasse_access_decide($1,true)", [req.kasse!.id]) as { status: string; code: string; nickname: string };
  expect(ok).toMatchObject({ status: "approved", nickname: "Anna" });
  expect(ok.code).toMatch(/^\d{6}$/);
  // Der zweite Admin sieht: schon erledigt, Anfrage gelesen
  expect(await rpc(boss, "kasse_access_decide($1,false)", [req.kasse!.id])).toMatchObject({ status: "approved", already: true });
  expect((await notes(boss)).find((n) => n.kind === "kasse_request")).toMatchObject({ read: true, kasse: { status: "approved", code: null } });

  // Anna bekommt die Antwort mit dem Passwort; andere sehen es nie
  const answer = (await notes(anna)).find((n) => n.kind === "kasse_answer");
  expect(answer).toMatchObject({ actor: { nickname: "Chef" }, kasse: { status: "approved", code: ok.code } });
  expect(await status()).toMatchObject({ state: "approved" });
  await expect(sell(anna, false)).rejects.toThrow(/kasse_locked/);

  // Falsches Passwort, dann richtig (mit Leerzeichen)
  const wrong = ok.code === "000000" ? "111111" : "000000";
  expect(await rpc(anna, "kasse_access_unlock($1,$2)", [event, wrong])).toEqual({ error: "wrong", left: 4 });
  expect(await rpc(ben, "kasse_access_unlock($1,$2)", [event, ok.code])).toEqual({ error: "no_code" });
  expect(await rpc(anna, "kasse_access_unlock($1,$2)", [event, `${ok.code.slice(0, 3)} ${ok.code.slice(3)}`])).toEqual({ state: "unlocked" });
  expect(await sell(anna, false)).toMatchObject({ sale: { receipt: 2 } });
  // Einmal-Passwort: danach weg
  expect((await notes(anna)).find((n) => n.kind === "kasse_answer")?.kasse?.code).toBeNull();
  const log = (await t.db.query<{ action: string; user_name: string }>("select action, user_name from public.staff_log where event_id=$1 and action like 'access_%' order by id", [event])).rows;
  expect(log).toEqual([{ action: "access_request", user_name: "Anna" }, { action: "access_approve", user_name: "Chef" }, { action: "access_unlock", user_name: "Anna" }]);
});

it("lehnt ab, sperrt nach 5 falschen Versuchen und lässt abgelaufene Passwörter verfallen", async () => {
  // Ablehnen
  await rpc(ben, "kasse_access_request($1)", [event]);
  const id = (await notes(chef)).find((n) => n.kind === "kasse_request" && n.actor.nickname === "Ben")!.kasse!.id;
  expect(await rpc(chef, "kasse_access_decide($1,false)", [id])).toMatchObject({ status: "denied", code: null });
  expect(await status(ben)).toMatchObject({ state: "denied" });
  expect((await notes(ben)).find((n) => n.kind === "kasse_answer")).toMatchObject({ kasse: { status: "denied", code: null } });
  // Neu anfragen geht, dann 5 Fehlversuche
  await rpc(ben, "kasse_access_request($1)", [event]);
  const id2 = (await notes(chef)).find((n) => n.kind === "kasse_request" && n.actor.nickname === "Ben" && n.kasse!.status === "pending")!.kasse!.id;
  const { code } = await rpc(chef, "kasse_access_decide($1,true)", [id2]) as { code: string };
  const bad = code === "999999" ? "888888" : "999999";
  for (let i = 0; i < 4; i++) expect(await rpc(ben, "kasse_access_unlock($1,$2)", [event, bad])).toMatchObject({ error: "wrong" });
  expect(await rpc(ben, "kasse_access_unlock($1,$2)", [event, bad])).toMatchObject({ error: "too_many" });
  expect(await rpc(ben, "kasse_access_unlock($1,$2)", [event, code])).toEqual({ error: "no_code" });
  expect(await status(ben)).toEqual({ state: "none" });
  // Abgelaufen
  await rpc(ben, "kasse_access_request($1)", [event]);
  const id3 = (await t.db.query<{ id: string }>("select id from public.kasse_access where user_id=$1 and status='pending'", [ben])).rows[0].id;
  const c3 = (await rpc(chef, "kasse_access_decide($1,true)", [id3]) as { code: string }).code;
  await t.db.query("update public.kasse_access set code_until = now() - interval '1 minute' where id=$1", [id3]);
  expect(await rpc(ben, "kasse_access_unlock($1,$2)", [event, c3])).toEqual({ error: "no_code" });
  expect(await status(ben)).toEqual({ state: "none" });
  // Vergangenes Event: keine Anfrage, Gäste gar nicht
  expect(await rpc(ben, "kasse_access_request($1)", [old])).toEqual({ error: "inactive" });
  await expect(rpc(guest, "kasse_access_request($1)", [event])).rejects.toThrow(/forbidden/);
  await expect(rpc(null, "kasse_access_status($1)", [event])).rejects.toThrow(/permission denied/);
  // Freigabe gilt nur bis 4 Stunden nach Ende
  await t.db.query("update public.events set starts_at = now() - interval '7 hours', ends_at = now() - interval '5 hours' where id=$1", [event]);
  expect(await status()).toEqual({ state: "none" });
  await t.db.query("update public.events set ends_at = now() + interval '5 hours', starts_at = now() - interval '1 hour' where id=$1", [event]);
});

it("darf zweimal laufen", async () => {
  await t.db.exec(readFileSync(new URL("../../supabase/migrations/20261226090000_kasse_zugang.sql", import.meta.url), "utf8"));
  expect(await status()).toEqual({ state: "unlocked" });
});
