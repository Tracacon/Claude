import { beforeAll, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const admin = uid(971);
const team = uid(972);
const member = uid(973);
const event = uid(974);
type R = Record<string, unknown> & { error?: string; sale?: { number: number; totalCents: number; persons: number }; next?: number };

const tiers = [
  { key: "early", label: "Early Access", from: "10:00", items: [
    { key: "adult", label: "Erwachsene", age: "ab 18 Jahren", cents: 2490 }, { key: "kid", label: "Kinder", age: "0–11 Jahre", cents: 990 }] },
  { key: "regular", label: "Regulär", from: "11:00", items: [
    { key: "adult", label: "Erwachsene", age: "ab 18 Jahren", cents: 1490 }, { key: "kid", label: "Kinder", age: "0–11 Jahre", cents: 100 }] },
  { key: "late", label: "Late Access", from: "14:00", items: [
    { key: "adult", label: "Erwachsene", age: "ab 18 Jahren", cents: 790 }, { key: "kid", label: "Kinder", age: "0–11 Jahre", cents: 100 }] },
];
const q = async <T = R>(user: string, sql: string, params: unknown[]) => (await t.as<{ r: T }>(user, sql, params)).rows[0].r;
const sell = (user: string, number: number, lines: unknown, request = crypto.randomUUID(), at: string | null = "15:00", rehearsal = true, method = "bar", tier: string | null = null) =>
  q(user, "select public.pos_sell($1,$2,$3,$4,$5::jsonb,$6,$7::time,$8) as r", [event, rehearsal, request, number, JSON.stringify(lines), method, at, tier]);
const state = (user: string, at: string | null = "15:00", rehearsal = true) => q(user, "select public.pos_state($1,$2,$3::time) as r", [event, rehearsal, at]);

beforeAll(async () => {
  t = await createDb();
  await t.member(admin, "KasseAdmin");
  await t.member(team, "KasseTeam");
  await t.member(member, "KasseGast");
  await t.db.query("update public.profiles set role='admin' where id=$1", [admin]);
  await t.db.query("update public.profiles set role='team' where id=$1", [team]);
  await t.db.query(
    "insert into public.events (id,odoo_id,name,starts_at,ends_at,published) values ($1,974,'Kassen-Test',now()-interval '1 hour',now()+interval '1 hour',true)",
    [event],
  );
});

it("sperrt Mitglieder, und nur Admins dürfen Preise setzen, bestätigen, abschließen und stornieren", async () => {
  await expect(state(member)).rejects.toThrow(/forbidden/);
  await expect(sell(member, 1, [{ key: "adult", qty: 1 }])).rejects.toThrow(/forbidden/);
  await expect(q(team, "select public.pos_set_prices($1,$2::jsonb) as r", [event, JSON.stringify(tiers)])).rejects.toThrow(/forbidden/);
  await expect(q(team, "select public.pos_confirm_prices($1) as r", [event])).rejects.toThrow(/forbidden/);
  await expect(q(team, "select public.pos_report($1,true) as r", [event])).rejects.toThrow(/forbidden/);
  await expect(q(team, "select public.pos_void($1,true,1,'Tippfehler') as r", [event])).rejects.toThrow(/forbidden/);
  await expect(t.as(team, "select * from public.pos_sales")).rejects.toThrow(/permission denied/);
  expect(await q(admin, "select public.pos_set_prices($1,$2::jsonb) as r", [event, JSON.stringify(tiers)])).toEqual({ ok: true });
});

it("wählt die Preisstufe nach der Uhr und rechnet den Preis auf dem Server", async () => {
  expect(await state(team, "10:30")).toMatchObject({ tier: { key: "early" }, nextTier: { label: "Regulär", from: "11:00" }, next: 1 });
  expect(await state(team, "13:59")).toMatchObject({ tier: { key: "regular" } });
  expect(await state(team, "14:00")).toMatchObject({ tier: { key: "late" }, nextTier: null });
  expect(await state(team, "08:00")).toMatchObject({ tier: { key: "early" } });
  const first = await sell(team, 1, [{ key: "adult", qty: 1 }, { key: "kid", qty: 2 }], crypto.randomUUID(), "15:00");
  expect(first).toMatchObject({ sale: { number: 1, totalCents: 790 + 200, persons: 3 }, next: 2 });
  const early = await sell(team, 2, [{ key: "adult", qty: 1 }], crypto.randomUUID(), "10:15", true, "karte");
  expect(early.sale).toMatchObject({ number: 2, totalCents: 2490 });
});

it("verlangt genau die nächste Nummer, wiederholt verlorene Antworten und lehnt falsche Eingaben ab", async () => {
  const request = crypto.randomUUID();
  expect(await sell(team, 3, [{ key: "kid", qty: 1 }], request)).toMatchObject({ sale: { number: 3 }, next: 4 });
  expect(await sell(team, 3, [{ key: "kid", qty: 1 }], request)).toMatchObject({ sale: { number: 3 }, replay: true, next: 4 });
  expect(await sell(team, 3, [{ key: "kid", qty: 1 }])).toEqual({ error: "stale", next: 4 });
  expect(await sell(team, 5, [{ key: "kid", qty: 1 }])).toEqual({ error: "stale", next: 4 });
  expect(await sell(team, 4, [])).toEqual({ error: "invalid" });
  expect(await sell(team, 4, [{ key: "adult", qty: 0 }])).toEqual({ error: "invalid" });
  expect(await sell(team, 4, [{ key: "adult", qty: 1 }, { key: "adult", qty: 1 }])).toEqual({ error: "invalid" });
  expect(await sell(team, 4, [{ key: "senior", qty: 1 }])).toEqual({ error: "invalid_item" });
  expect(await sell(team, 4, [{ key: "adult", qty: 1 }], crypto.randomUUID(), "15:00", true, "bitcoin")).toEqual({ error: "invalid" });
  expect(await sell(team, 4, [{ key: "adult", qty: 1 }], crypto.randomUUID(), "14:00", true, "bar", "regular")).toEqual({ error: "tier_changed" });
  expect((await state(team)).next).toBe(4);
});

it("öffnet den Echtbetrieb erst nach „Preise geprüft“, und jede Preisänderung nimmt die Bestätigung zurück", async () => {
  expect(await sell(team, 1, [{ key: "adult", qty: 1 }], crypto.randomUUID(), null, false)).toEqual({ error: "prices_unconfirmed" });
  expect(await state(team, null, false)).toMatchObject({ open: false, pricesConfirmed: false });
  expect(await q(admin, "select public.pos_confirm_prices($1) as r", [event])).toEqual({ ok: true });
  expect(await state(team, null, false)).toMatchObject({ open: true, pricesConfirmed: true });
  const live = await sell(team, 1, [{ key: "adult", qty: 1 }], crypto.randomUUID(), null, false);
  expect(live.sale).toMatchObject({ number: 1 });
  await q(admin, "select public.pos_set_prices($1,$2::jsonb) as r", [event, JSON.stringify(tiers)]);
  expect(await state(team, null, false)).toMatchObject({ open: false });
  expect(await q(admin, "select public.pos_set_prices($1,'[]'::jsonb) as r", [event])).toEqual({ error: "invalid" });
  expect(await q(admin, "select public.pos_set_prices($1,$2::jsonb) as r", [event, JSON.stringify([{ ...tiers[0], items: [{ key: "x", label: "x", age: "", cents: -1 }] }])])).toEqual({ error: "invalid" });
  expect((await q(admin, "select public.pos_prices($1) as r", [event]) as { tiers: unknown[] }).tiers).toHaveLength(3);
});

it("storniert nur mit Grund durch Admins, behält die Nummer und rechnet im Abschluss sauber", async () => {
  expect(await q(admin, "select public.pos_void($1,true,2,'x') as r", [event])).toEqual({ error: "reason" });
  expect(await q(admin, "select public.pos_void($1,true,2,'Falsche Preisstufe gewählt') as r", [event])).toEqual({ ok: true });
  expect(await q(admin, "select public.pos_void($1,true,2,'Falsche Preisstufe gewählt') as r", [event])).toEqual({ error: "already_voided" });
  expect(await q(admin, "select public.pos_void($1,true,99,'gibt es nicht') as r", [event])).toEqual({ error: "not_found" });
  await expect(t.db.query("update public.pos_sales set total_cents = 1 where number = 1")).rejects.toThrow(/pos_sales_immutable/);
  await expect(t.db.query("delete from public.pos_sales where number = 1")).rejects.toThrow(/pos_sales_immutable/);
  const next = await sell(team, 4, [{ key: "adult", qty: 1 }]);
  expect(next.sale).toMatchObject({ number: 4 });
  const report = await q<R>(admin, "select public.pos_report($1,true) as r", [event]);
  expect(report).toMatchObject({ sales: 3, persons: 5, totalCents: 990 + 100 + 790, lastNumber: 4, numbersMissing: 0, deskQueue: null });
  expect(report.voided).toEqual([expect.objectContaining({ number: 2, totalCents: 2490, reason: "Falsche Preisstufe gewählt", by: "KasseAdmin", cashier: "KasseTeam" })]);
  expect((await state(team)).recent).toHaveLength(4);
});
