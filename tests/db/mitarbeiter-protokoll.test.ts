import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const anna = uid(1181), bea = uid(1182), admin = uid(1183), guest = uid(1184), event = uid(1185);
type Entry = { id: number; area: string; action: string; number: number | null; detail: Record<string, unknown>; name: string | null };
type Log = { people: { id: string; name: string; actions: number; sales: number; cents: number }[]; entries: Entry[] };
const rpc = async <T = Record<string, unknown>,>(who: string | null, sql: string, args: unknown[]) => (await t.as<{ r: T }>(who, `select public.${sql} as r`, args)).rows[0].r;
const log = (area: string | null = null, user: string | null = null, who = admin) => rpc<Log>(who, "staff_log_read($1,true,$2,$3)", [event, area, user]);
const desk = (who: string, action: string, number: number | null = null) => rpc(who, "pos_desk_action($1,true,$2,$3,$4)", [event, action, number, crypto.randomUUID()]);
const sell = (who: string, number = 0) => rpc(who, "pos_sell($1,true,$2,$3,$4,'bar','12:00','regular')", [event, crypto.randomUUID(), number, JSON.stringify([{ key: "adult", qty: 2, cents: 1490 }])]);
const door = async (who: string, action: string, value: number | null = null, first = 0) => {
  const s = await rpc<{ revision: number } | null>(who, "entry_status_v3($1,true,true,false)", [event]);
  return rpc(who, "entry_command_v3($1,true,$2,$3,$4,$5,$6,false)", [event, action, value, s?.revision ?? 0, crypto.randomUUID(), first]);
};
/** Neue Einträge seit dem letzten Aufruf, älteste zuerst */
let seen = 0;
const fresh = async () => {
  const rows = (await log()).entries.filter((e) => e.id > seen).reverse();
  seen = Math.max(seen, ...rows.map((e) => e.id));
  return rows.map((e) => [e.name, e.area, e.action, e.number]);
};
const file = () => t.db.exec(readFileSync(new URL("../../supabase/migrations/20261225200000_mitarbeiter_protokoll.sql", import.meta.url), "utf8"));

beforeAll(async () => {
  t = await createDb();
  for (const [id, n] of [[anna, "Anna"], [bea, "Bea"], [admin, "Chef"], [guest, "Gast"]]) await t.member(id, n);
  await t.db.query("update public.profiles set role='team' where id in ($1,$2)", [anna, bea]);
  await t.db.query("update public.profiles set role='admin' where id=$1", [admin]);
  await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values ($1,1185,'Protokoll',now()-interval '1 hour',now()+interval '5 hours',true)", [event]);
  await rpc(admin, "pos_set_prices($1,$2::jsonb)", [event, JSON.stringify([{ key: "regular", label: "Regulär", from: "11:00", items: [{ key: "adult", label: "Erwachsene", age: "18+", cents: 1490 }] }, { key: "late", label: "Spät", from: "14:00", items: [{ key: "adult", label: "Erwachsene", age: "18+", cents: 790 }] }])]);
});

it("hält an der Tageskasse jedes Konto einzeln fest", async () => {
  await desk(anna, "open");
  await sell(anna);
  await sell(bea);
  await desk(bea, "issue");
  await desk(anna, "next");
  await desk(bea, "miss", 1);
  await rpc(admin, "pos_void($1,true,2,'Falsch getippt')", [event]);
  await desk(bea, "close");
  expect(await fresh()).toEqual([
    ["Anna", "kasse", "open", null], ["Anna", "kasse", "sale", 1], ["Bea", "kasse", "sale", 2], ["Bea", "kasse", "issue", 1],
    ["Anna", "kasse", "call", 1], ["Bea", "kasse", "miss", 1], ["Chef", "kasse", "void", 2], ["Bea", "kasse", "close", null],
  ]);
  const { people, entries } = await log("kasse", bea);
  expect(people.find((p) => p.name === "Bea")).toMatchObject({ sales: 1, cents: 2980 });
  expect(new Set(entries.map((e) => e.name))).toEqual(new Set(["Bea"]));
  // Abgelehnte Verkäufe stehen nicht im Protokoll
  expect(await sell(anna)).toHaveProperty("error");
  expect(await fresh()).toEqual([]);
});

it("hält am Einlass Öffnen, Stopp, Nummern und Sperre fest", async () => {
  await door(admin, "open");
  await door(admin, "stop", 10);
  await door(admin, "adjust", 5);
  await door(admin, "issue"); await door(admin, "issue");
  await door(admin, "plan", 1);
  await door(admin, "plan", 0);
  await door(admin, "open");
  await door(admin, "call", 2);
  await door(admin, "admit", 1);
  await door(admin, "miss", 2);
  await door(admin, "unmiss", 2);
  await door(admin, "hold");
  await door(admin, "release");
  await door(admin, "close");
  await door(admin, "open");
  expect(await fresh()).toEqual([["open", null], ["stop", null], ["adjust", null], ["issue", 1], ["issue", 2], ["plan", null], ["plan", null], ["open", null],
    ["call", 2], ["admit", 1], ["miss", 2], ["unmiss", 2], ["hold", null], ["release", null], ["close", null], ["open", null]].map(([a, n]) => ["Chef", "einlass", a, n]));
});

it("automatischer Aufruf nach dem Stopp wird keinem Konto zugeschrieben, auch wenn ein Gast ihn auslöst", async () => {
  await door(admin, "stop", 10, 1);
  await door(admin, "issue");
  await fresh();
  await t.db.query("update public.entry_queues set stop_until=clock_timestamp()-interval '1 second' where event_id=$1 and not desk", [event]);
  await rpc(guest, "entry_status_v3($1,true,false,false)", [event]).catch(() => null);
  await rpc(anna, "entry_status_v3($1,true,true,false)", [event]);
  expect(await fresh()).toEqual([[null, "einlass", "call", 3]]);
});

it("Preise, Freigabe und Zeiten stehen einmal im Protokoll des Echtbetriebs", async () => {
  await rpc(admin, "pos_confirm_prices($1)", [event]);
  await rpc(admin, "pos_set_control($1,true)", [event]);
  await rpc(admin, "entry_times_save($1,null,'11:00',null,'18:00')", [event]);
  const real = await rpc<Log>(admin, "staff_log_read($1,false)", [event]);
  expect(real.entries.map((e) => e.action).reverse()).toEqual(["prices", "prices_confirm", "control_on", "times"]);
});

it("nur Admins lesen das Protokoll, niemand ändert es", async () => {
  await expect(log(null, null, anna)).rejects.toThrow(/forbidden/);
  await expect(log(null, null, guest)).rejects.toThrow(/forbidden/);
  await expect(t.as(admin, "select * from public.staff_log")).rejects.toThrow(/permission denied/);
  await expect(t.as(anna, "select public.staff_log_add($1,true,'kasse','sale',1,null)", [event])).rejects.toThrow(/permission denied/);
  await expect(t.db.query("delete from public.staff_log")).rejects.toThrow(/staff_log_immutable/);
  await expect(t.db.query("update public.staff_log set user_name='X'")).rejects.toThrow(/staff_log_immutable/);
});

it("Neustart der Probe löscht das Protokoll nicht; die SQL-Datei darf zweimal laufen", async () => {
  await fresh();
  const before = (await log()).entries.length;
  await rpc(anna, "pos_reset_rehearsal($1)", [event]);
  expect(await fresh()).toEqual([["Anna", "kasse", "reset", null]]);
  await file();
  expect((await log()).entries.length).toBe(before + 1);
});

it("trägt frühere Verkäufe beim ersten Ausführen nach; Name bleibt auch nach Umbenennung", async () => {
  await desk(anna, "open");
  await sell(anna);
  await t.db.exec("drop table public.staff_log cascade");
  await file();
  await t.db.query("update public.profiles set nickname='Annika' where id=$1", [anna]);
  expect((await log()).entries).toMatchObject([{ name: "Anna", action: "sale", detail: { cents: 2980, method: "bar" } }]);
});
