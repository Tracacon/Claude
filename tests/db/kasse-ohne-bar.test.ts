import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

// Echte Tageskasse ohne Bar: Bargeld läuft über die offene Kasse, die App bucht nur Karte und PayPal
let t: Awaited<ReturnType<typeof createDb>>;
const anna = uid(1401), chef = uid(1402), event = uid(1403);
type R = Record<string, unknown>;
const rpc = async (who: string | null, sql: string, args: unknown[] = []) => (await t.as<{ r: R }>(who, `select public.${sql} as r`, args)).rows[0].r;
const lines = JSON.stringify([{ key: "adult", qty: 1, cents: 1490 }]);
const sell = (who: string, rehearsal: boolean, method: string, number = 0) =>
  rpc(who, `pos_sell($1,${rehearsal},$2,${number},$3,'${method}',${rehearsal ? "'12:00'" : "null"},'regular')`, [event, crypto.randomUUID(), lines]);
const desk = (who: string, rehearsal: boolean, action: string) =>
  rpc(who, `pos_desk_action($1,${rehearsal},'${action}',null,$2)`, [event, action === "issue" ? crypto.randomUUID() : null]);

beforeAll(async () => {
  t = await createDb();
  await t.member(anna, "Anna"); await t.member(chef, "Chef");
  await t.db.query("update public.profiles set role='team' where id=$1", [anna]);
  await t.db.query("update public.profiles set role='admin' where id=$1", [chef]);
  await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values ($1,1403,'Messe',now()-interval '1 hour',now()+interval '5 hours',true)", [event]);
  await rpc(chef, "pos_set_prices($1,$2::jsonb)", [event, JSON.stringify([{ key: "regular", label: "Regulär", from: "00:00", items: [{ key: "adult", label: "Erwachsene", age: "18+", cents: 1490 }] }])]);
  await rpc(chef, "pos_confirm_prices($1)", [event]);
  await rpc(chef, "pos_set_control($1,true)", [event]);
  await desk(chef, false, "open"); await desk(chef, true, "open");
});

it("lehnt Bar im Echtbetrieb ab, Karte geht, die Probe darf weiter alles", async () => {
  await expect(sell(chef, false, "bar")).rejects.toThrow(/cash_off/);
  expect(await sell(chef, false, "karte")).toMatchObject({ sale: { receipt: 1 } });
  expect(await sell(anna, true, "bar")).toMatchObject({ sale: { receipt: 1 } });
  expect((await t.db.query("select count(*)::int n from public.pos_sales where not rehearsal and method='bar'")).rows[0]).toEqual({ n: 0 });
});

it("schließt eine aufgerufene Nummer als bar an der offenen Kasse ab, ohne Betrag", async () => {
  for (let i = 0; i < 3; i++) await desk(chef, false, "issue");
  expect(await desk(chef, false, "next")).toMatchObject({ ok: true, number: 1 });
  // Nur die aufgerufene Nummer; Teammitglied ohne Freigabe gar nicht
  expect(await rpc(chef, "pos_cash_open($1,false,2)", [event])).toEqual({ error: "stale", next: 1 });
  await expect(rpc(anna, "pos_cash_open($1,false,1)", [event])).rejects.toThrow(/kasse_locked/);
  expect(await rpc(chef, "pos_cash_open($1,false,1)", [event])).toEqual({ ok: true, next: 2 });
  expect(await rpc(chef, "pos_cash_open($1,false,1)", [event])).toEqual({ error: "stale", next: 2 });
  // Kein Verkauf gespeichert, Nummer 1 wird nicht wieder aufgerufen
  expect((await t.db.query("select count(*)::int n from public.pos_sales where not rehearsal and queue_number=1")).rows[0]).toEqual({ n: 0 });
  expect(await sell(chef, false, "karte", 2)).toMatchObject({ sale: { number: 2 } });
  expect((await t.db.query("select cash_number from public.entry_queues where event_id=$1 and not rehearsal and desk", [event])).rows[0]).toEqual({ cash_number: 3 });
  // Probe: Teammitglieder dürfen üben
  await desk(anna, true, "issue");
  await desk(anna, true, "next");
  expect(await rpc(anna, "pos_cash_open($1,true,1)", [event])).toEqual({ ok: true, next: null });
  const log = (await t.db.query<{ action: string; number: number }>("select action, number from public.staff_log where event_id=$1 and action='cash_open' order by id", [event])).rows;
  expect(log).toEqual([{ action: "cash_open", number: 1 }, { action: "cash_open", number: 1 }]);
  await expect(rpc(null, "pos_cash_open($1,true,1)", [event])).rejects.toThrow(/permission denied/);
});

it("darf zweimal laufen", async () => {
  await t.db.exec(readFileSync(new URL("../../supabase/migrations/20261226140000_kasse_ohne_bar.sql", import.meta.url), "utf8"));
  await expect(sell(chef, false, "bar")).rejects.toThrow(/cash_off/);
});
