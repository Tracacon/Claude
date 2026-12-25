import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const anna = uid(1291), ben = uid(1292), admin = uid(1293), guest = uid(1294), event = uid(1295);
type Person = { name: string; station: string | null; active: boolean; band: number; out: number };
type Hall = { error?: string; inside: number; capacity: number | null; scanned: number | null; scannedBy: string | null; band: number; out: number;
  correction: number; sold: number; people: Person[]; scans: { scanned: number; by: string }[]; mine: string | null };
const rpc = async (who: string | null, sql: string, args: unknown[]) => (await t.as<{ r: Hall }>(who, `select public.${sql} as r`, args)).rows[0].r;
const get = (who = anna) => rpc(who, "entry_hall_get($1,true)", [event]);

beforeAll(async () => {
  t = await createDb();
  for (const [id, n] of [[anna, "Anna"], [ben, "Ben"], [admin, "Chef"], [guest, "Gast"]]) await t.member(id, n);
  await t.db.query("update public.profiles set role='team' where id = any($1)", [[anna, ben]]);
  await t.db.query("update public.profiles set role='admin' where id=$1", [admin]);
  await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values ($1,1295,'Zählen',now()-interval '1 hour',now()+interval '5 hours',true)", [event]);
});

it("zählt mehrere Zählstellen live und rechnet die gescannten Tickets dazu", async () => {
  expect(await get()).toMatchObject({ inside: 0, scanned: null, band: 0, out: 0, people: [], mine: null });
  // Anna zählt Bändchen am Eingang, Ben steht am Ausgang
  expect(await rpc(anna, "entry_hall_join($1,true,'band')", [event])).toMatchObject({ mine: "band" });
  await rpc(ben, "entry_hall_join($1,true,'out')", [event]);
  for (let i = 0; i < 3; i++) await rpc(anna, "entry_hall_tick($1,true,'band',1)", [event]);
  await rpc(ben, "entry_hall_tick($1,true,'out',2)", [event]);
  // Vertippt: wieder eins zurück
  await rpc(anna, "entry_hall_tick($1,true,'band',-1)", [event]);
  // Scannerstand nachtragen, später erneut: es gilt der neueste
  await rpc(ben, "entry_hall_scan($1,true,400)", [event]);
  const h = await rpc(anna, "entry_hall_scan($1,true,450)", [event]);
  expect(h).toMatchObject({ inside: 450 + 2 - 2, scanned: 450, scannedBy: "Anna", band: 2, out: 2, mine: "band" });
  expect(h.scans.map((s) => s.scanned)).toEqual([450, 400]);
  expect(h.people).toEqual([
    expect.objectContaining({ name: "Anna", station: "band", active: true, band: 2, out: 0 }),
    expect.objectContaining({ name: "Ben", station: "out", active: true, band: 0, out: 2 }),
  ]);
  // Ben meldet sich ab: seine Zählung bleibt stehen
  expect(await rpc(ben, "entry_hall_join($1,true,null)", [event])).toMatchObject({ mine: null, inside: 450 });
  expect((await get()).people.find((p) => p.name === "Ben")).toMatchObject({ station: null, active: false, out: 2 });
  // Nach 45 Sekunden ohne Lebenszeichen gilt Anna als nicht mehr aktiv
  await t.db.query("update public.entry_hall_counters set seen_at = now() - interval '1 minute' where user_id=$1", [anna]);
  expect((await get()).people.find((p) => p.name === "Anna")).toMatchObject({ station: "band", active: false });
});

it("lässt Admins die Belegung korrigieren und prüft die Rechte", async () => {
  expect(await rpc(admin, "entry_hall_set($1,true,500,600)", [event])).toMatchObject({ inside: 500, capacity: 600, correction: 50 });
  // Danach zählt alles normal weiter
  await rpc(anna, "entry_hall_tick($1,true,'band',1)", [event]);
  await rpc(anna, "entry_hall_scan($1,true,460)", [event]);
  expect(await get()).toMatchObject({ inside: 511 });
  await expect(rpc(anna, "entry_hall_set($1,true,1,null)", [event])).rejects.toThrow();
  await expect(rpc(guest, "entry_hall_get($1,true)", [event])).rejects.toThrow();
  await expect(rpc(guest, "entry_hall_tick($1,true,'band',1)", [event])).rejects.toThrow();
  expect(await rpc(anna, "entry_hall_tick($1,true,'band',0)", [event])).toEqual({ error: "invalid" });
  expect(await rpc(anna, "entry_hall_tick($1,true,'quatsch',1)", [event])).toEqual({ error: "invalid" });
  expect(await rpc(anna, "entry_hall_scan($1,true,-1)", [event])).toEqual({ error: "invalid" });
  // Nie unter null, auch wenn am Ausgang mehr gezählt wird
  await rpc(ben, "entry_hall_tick($1,true,'out',10)", [event]);
  expect((await get()).inside).toBe(501);
  // Der Scannerstand steht mit Konto im Protokoll
  const log = await t.db.query<{ n: number }>("select count(*)::int n from public.staff_log where event_id=$1 and action='hall_scan'", [event]);
  expect(log.rows[0].n).toBe(3);
});

it("schreibt den Einlass einzelner Kassentickets ins Protokoll", async () => {
  await rpc(admin, "pos_set_prices($1,$2::jsonb)", [event, JSON.stringify([{ key: "regular", label: "Regulär", from: "09:00", items: [{ key: "adult", label: "Erwachsene", age: "18+", cents: 1490 }] }])]);
  await rpc(anna, "pos_desk_action($1,true,'open',null,$2)", [event, crypto.randomUUID()]);
  await rpc(anna, "pos_sell($1,true,$2,0,$3,'bar','12:00','regular')", [event, crypto.randomUUID(), JSON.stringify([{ key: "adult", qty: 2, cents: 1490 }])]);
  const code = (await t.db.query<{ code: string }>("select code from public.pos_tickets where event_id=$1 limit 1", [event])).rows[0].code;
  const s = await rpc(admin, "entry_status_v3($1,true,true,false)", [event]) as unknown as { revision: number } | null;
  await rpc(admin, "entry_command_v3($1,true,'open',null,$2,$3,0,false)", [event, s?.revision ?? 0, crypto.randomUUID()]);
  expect(await rpc(anna, "pos_ticket_check($1,true,$2,'one')", [event, code])).toMatchObject({ admittedNow: 1 });
  const log = await t.db.query<{ n: number }>("select count(*)::int n from public.staff_log where event_id=$1 and action='ticket_admit' and detail->>'ticket'=$2", [event, code]);
  expect(log.rows[0].n).toBe(1);
});

it("übernimmt den alten Zählerstand, startet die Probe neu und lässt sich zweimal ausführen", async () => {
  const file = readFileSync(new URL("../../supabase/migrations/20261225230000_hallenzaehler_stationen.sql", import.meta.url), "utf8");
  await t.db.exec(file);
  expect((await get()).inside).toBe(501);
  // Alter Stand vor dem Update: wird zur Korrektur
  await t.db.query("update public.entry_hall set inside = 7 where event_id=$1", [event]);
  await t.db.exec(file);
  expect((await get()).inside).toBe(508);
  // Probe neu starten (die Einlass-Schlange der Probe gibt es seit dem Öffnen oben): alles der Probe weg
  await rpc(admin, "pos_reset_rehearsal($1)", [event]);
  expect(await get()).toMatchObject({ inside: 0, scanned: null, people: [], capacity: null });
});
