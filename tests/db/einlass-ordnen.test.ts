import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const anna = uid(1191), admin = uid(1192), guest = uid(1193), event = uid(1194);
type Ticket = { code: string; label: string; admitted: boolean };
type Check = { error?: string; sale: number; persons: number; admittedNow: number; tier: string; tickets: Ticket[] };
const rpc = async <T = Record<string, unknown>,>(who: string | null, sql: string, args: unknown[]) => (await t.as<{ r: T }>(who, `select public.${sql} as r`, args)).rows[0].r;
const sell = (lines: { key: string; qty: number; cents: number }[], request: string = crypto.randomUUID()) =>
  rpc<{ sale: { receipt: number; ticketCode: string } }>(anna, "pos_sell($1,true,$2,0,$3,'bar','12:00','regular')", [event, request, JSON.stringify(lines)]);
const tickets = async (sale: number) => (await rpc<Record<string, Ticket[]>>(anna, "pos_sale_tickets($1,true,$2)", [event, [sale]]))[String(sale)];
const check = (code: string, admit: string | null = null) => rpc<Check>(admin, "pos_ticket_check($1,true,$2,$3)", [event, code, admit]);
const door = async (action: string, value: number | null = null) => {
  const s = await rpc<{ revision: number } | null>(admin, "entry_status_v3($1,true,true,false)", [event]);
  return rpc(admin, "entry_command_v3($1,true,$2,$3,$4,$5,0,false)", [event, action, value, s?.revision ?? 0, crypto.randomUUID()]);
};

beforeAll(async () => {
  t = await createDb();
  for (const [id, n] of [[anna, "Anna"], [admin, "Chef"], [guest, "Gast"]]) await t.member(id, n);
  await t.db.query("update public.profiles set role='team' where id=$1", [anna]);
  await t.db.query("update public.profiles set role='admin' where id=$1", [admin]);
  await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values ($1,1194,'Ordnen',now()-interval '1 hour',now()+interval '5 hours',true)", [event]);
  await rpc(admin, "pos_set_prices($1,$2::jsonb)", [event, JSON.stringify([{ key: "regular", label: "Regulär", from: "09:00", items: [
    { key: "adult", label: "Erwachsene", age: "18+", cents: 1490 }, { key: "kid", label: "Kinder", age: "6–17", cents: 590 }] }])]);
  await rpc(anna, "pos_desk_action($1,true,'open',null,$2)", [event, crypto.randomUUID()]);
});

it("gibt jeder Person eine eigene Ticketnummer", async () => {
  const { sale } = await sell([{ key: "adult", qty: 7, cents: 1490 }, { key: "kid", qty: 3, cents: 590 }]);
  const list = await tickets(sale.receipt);
  expect(list).toHaveLength(10);
  expect(new Set(list.map((x) => x.code)).size).toBe(10);
  expect(list.every((x) => /^[ACDEFGHJKMNPQRTUVWXY34679]{6}$/.test(x.code))).toBe(true);
  expect(list.filter((x) => x.label === "Kinder")).toHaveLength(3);
  // Gäste sehen keine Tickets
  await expect(rpc(guest, "pos_sale_tickets($1,true,$2)", [event, [sale.receipt]])).rejects.toThrow();
});

it("lässt einzeln oder den ganzen Kauf ein, jedes Ticket nur einmal", async () => {
  const { sale } = await sell([{ key: "adult", qty: 4, cents: 1490 }]);
  const [a, b] = await tickets(sale.receipt);
  // Einlass noch nicht geöffnet
  expect((await check(a.code, "one")).error).toBe("entry_closed");
  await door("open");
  const seen = await check(` ${a.code.slice(0, 3).toLowerCase()} ${a.code.slice(3)} `);
  expect(seen).toMatchObject({ sale: sale.receipt, persons: 4, tier: "Regulär", admittedNow: 0 });
  expect(await check(a.code, "one")).toMatchObject({ admittedNow: 1 });
  expect((await check(a.code, "one")).error).toBe("ticket_used");
  const all = await check(b.code, "all");
  expect(all.admittedNow).toBe(3);
  expect(all.tickets.every((x) => x.admitted)).toBe(true);
  expect((await check(b.code, "all")).error).toBe("ticket_used");
  expect((await check("XXXXXX")).error).toBe("ticket_invalid");
  // Während einer Pause kommt niemand rein
  const other = (await tickets((await sell([{ key: "adult", qty: 1, cents: 1490 }])).sale.receipt))[0];
  await door("hold");
  expect((await check(other.code, "one")).error).toBe("entry_closed");
  await door("release");
});

it("zählt eingelassene Tickets an der Kasse mit und sperrt stornierte", async () => {
  const admitted = async () => (await rpc<{ admittedPersons: number }>(anna, "pos_state($1,true,'12:00')", [event])).admittedPersons
    + await rpc<number>(anna, "pos_tickets_admitted($1,true)", [event]);
  const before = await admitted();
  const { sale } = await sell([{ key: "kid", qty: 2, cents: 590 }]);
  const [x, y] = await tickets(sale.receipt);
  await check(x.code, "one");
  expect(await admitted()).toBe(before + 1);
  await rpc(admin, "pos_void($1,true,$2,'Falsch getippt')", [event, sale.receipt]);
  expect((await check(y.code, "one")).error).toBe("ticket_void");
});

it("nimmt alte Ticketcodes noch an und lässt damit den ganzen Kauf ein", async () => {
  const { sale } = await sell([{ key: "adult", qty: 3, cents: 1490 }]);
  expect(await check(sale.ticketCode, "all")).toMatchObject({ admittedNow: 3 });
  expect((await check((await tickets(sale.receipt))[0].code, "one")).error).toBe("ticket_used");
});

it("gibt Käufern während der Pause Einlass-Nummern hinten in derselben Schlange", async () => {
  const request = crypto.randomUUID();
  expect(await rpc(anna, "entry_issue_many($1,true,3,$2)", [event, request])).toEqual({ error: "not_stopped" });
  await door("stop", 10);
  await rpc(admin, "entry_command_v3($1,true,'issue',null,0,$2,0,false)", [event, crypto.randomUUID()]);
  const first = await rpc<{ from: number; to: number }>(anna, "entry_issue_many($1,true,3,$2)", [event, request]);
  expect(first).toEqual({ from: 2, to: 4 });
  // Wiederholung nach verlorener Antwort: dieselben Nummern
  expect(await rpc(anna, "entry_issue_many($1,true,3,$2)", [event, request])).toEqual(first);
  const s = await rpc<{ issued: number }>(admin, "entry_status_v3($1,true,true,false)", [event]);
  expect(s.issued).toBe(4);
  await door("open");
});

it("zählt die Halle und merkt sich den Grund der Pause", async () => {
  expect(await rpc(anna, "entry_hall_get($1,true)", [event])).toMatchObject({ inside: 0, capacity: null });
  await rpc(anna, "entry_hall_change($1,true,5)", [event]);
  expect(await rpc(anna, "entry_hall_change($1,true,-8)", [event])).toMatchObject({ inside: 0 });
  // Zahl korrigieren geht nur mit frischem Scannerstand (seit 20261225230000_hallenzaehler_stationen.sql)
  await rpc(anna, "entry_hall_scan($1,true,0)", [event]);
  expect(await rpc(admin, "entry_hall_set($1,true,780,900)", [event])).toMatchObject({ inside: 780, capacity: 900 });
  expect(await rpc(anna, "entry_hall_change($1,true,1)", [event])).toMatchObject({ inside: 781, capacity: 900 });
  await expect(rpc(guest, "entry_hall_change($1,true,1)", [event])).rejects.toThrow();

  await expect(rpc(anna, "entry_reason_set($1,true,'full')", [event])).rejects.toThrow(/forbidden/);
  await expect(rpc(anna, "pos_ticket_check($1,true,$2,$3)", [event, "TEST", null])).rejects.toThrow(/forbidden/);
  await expect(rpc(anna, "pos_ticket_check($1,true,$2,$3)", [event, "TEST", "one"])).rejects.toThrow(/forbidden/);
  await rpc(admin, "entry_reason_set($1,true,'wardrobe')", [event]);
  expect(await rpc(admin, "entry_status_v4($1,true,true,false)", [event])).toMatchObject({ pauseReason: "wardrobe" });
  expect(await rpc(admin, "entry_reason_set($1,true,'quatsch')", [event])).toEqual({ error: "invalid" });
  await expect(rpc(guest, "entry_reason_set($1,true,'full')", [event])).rejects.toThrow();
});

it("setzt beim Neustart der Probe alles zurück und lässt sich zweimal ausführen", async () => {
  await rpc(admin, "pos_reset_rehearsal($1)", [event]);
  expect(await rpc(anna, "entry_hall_get($1,true)", [event])).toMatchObject({ inside: 0, capacity: null });
  expect((await t.db.query<{ n: number }>("select count(*)::int n from public.pos_tickets where event_id=$1", [event])).rows[0].n).toBe(0);
  await t.db.exec(readFileSync(new URL("../../supabase/migrations/20261225220000_einlass_ordnen.sql", import.meta.url), "utf8"));
  await t.db.exec(readFileSync(new URL("../../supabase/migrations/20261231040000_einlass_admin_rpc.sql", import.meta.url), "utf8"));
  await t.db.exec(readFileSync(new URL("../../supabase/migrations/20261231040000_einlass_admin_rpc.sql", import.meta.url), "utf8"));
  await rpc(anna, "pos_desk_action($1,true,'open',null,$2)", [event, crypto.randomUUID()]);
  const { sale } = await sell([{ key: "adult", qty: 2, cents: 1490 }]);
  expect(await tickets(sale.receipt)).toHaveLength(2);
});

it("versieht ältere Verkäufe nachträglich mit Tickets", async () => {
  const old = await createDb(["20261225220000_einlass_ordnen.sql", "20261225230000_hallenzaehler_stationen.sql", "20261229100000_belegungsmonitor_gast.sql", "20261231040000_einlass_admin_rpc.sql", "20270101000000_tageskasse_warteplatz.sql", "20270101010000_warteliste_monitor_uebergabe.sql", "20270101020000_einlass_warteliste_verknuepft.sql", "20270101030000_monitor_fernsteuerung.sql", "20270101040000_warteliste_teamfreigabe.sql", "20270101050000_belegung_scannerstand.sql", "20270101060000_belegung_warteliste.sql", "20270101080000_hallenzaehler_batch.sql"]);
  const o = uid(1195), ev = uid(1196);
  await old.member(o, "Olli");
  await old.db.query("update public.profiles set role='admin' where id=$1", [o]);
  await old.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values ($1,1196,'Alt',now()-interval '1 hour',now()+interval '5 hours',true)", [ev]);
  const call = (sql: string, args: unknown[]) => old.as(o, `select public.${sql}`, args);
  await call("pos_set_prices($1,$2::jsonb)", [ev, JSON.stringify([{ key: "regular", label: "Regulär", from: "09:00", items: [{ key: "adult", label: "Erwachsene", age: "18+", cents: 1490 }] }])]);
  await call("pos_desk_action($1,true,'open',null,$2)", [ev, crypto.randomUUID()]);
  await call("pos_sell($1,true,$2,0,$3,'bar','12:00','regular')", [ev, crypto.randomUUID(), JSON.stringify([{ key: "adult", qty: 5, cents: 1490 }])]);
  await old.db.exec(readFileSync(new URL("../../supabase/migrations/20261225220000_einlass_ordnen.sql", import.meta.url), "utf8"));
  expect((await old.db.query<{ n: number }>("select count(*)::int n from public.pos_tickets where event_id=$1", [ev])).rows[0].n).toBe(5);
});
