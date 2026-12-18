// Scan-Guthaben mit Belohnungen (Migration 20261211120000_scan_guthaben.sql).
import { beforeAll, describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const ana = uid(301);
const ben = uid(302);
const tom = uid(303);

type Credit = { unlimited: boolean; balance: number | null };
const credit = async (user: string) => (await t.as<{ v: Credit }>(user, "select public.my_scan_credit() as v")).rows[0].v;
const use = async (user: string) => (await t.as<{ v: number | null }>(user, "select public.use_scan_credit() as v")).rows[0].v;
const confirm = async (user: string, n: number) =>
  (await t.as<{ v: number | null }>(user, "select public.confirm_scanned_cards($1) as v", [n])).rows[0].v;

beforeAll(async () => {
  t = await createDb();
  await t.member(ana, "Ana");
  await t.member(ben, "Ben");
  await t.member(tom, "Tom");
  await t.db.query("update public.profiles set role = 'team' where id = $1", [tom]);
});

describe("Scan-Guthaben", () => {
  it("50 Scans zum Start, nur einmal", async () => {
    expect(await credit(ana)).toEqual({ unlimited: false, balance: 50 });
    expect(await credit(ana)).toEqual({ unlimited: false, balance: 50 });
  });

  it("jeder Scan kostet 1, bei 0 ist Schluss", async () => {
    expect(await use(ana)).toBe(49);
    await t.db.query("update public.scan_credit set balance = 1 where user_id = $1", [ana]);
    expect(await use(ana)).toBe(0);
    await expect(use(ana)).rejects.toThrow(/scan_credit_empty/);
  });

  it("Team und Admins scannen ohne Guthaben", async () => {
    expect(await credit(tom)).toEqual({ unlimited: true, balance: null });
    expect(await use(tom)).toBeNull();
  });

  it("25 Scans je Event-Check-in, für jedes Event nur einmal", async () => {
    const ev = (await t.db.query<{ id: string }>(
      "insert into public.events (odoo_id, name, starts_at, ends_at) values (9001, 'Tracacon Stuttgart', now(), now() + interval '6 hours') returning id",
    )).rows[0].id;
    await t.db.query("insert into public.checkins (event_id, user_id) values ($1, $2)", [ev, ana]);
    expect((await credit(ana)).balance).toBe(25);
    expect((await credit(ana)).balance).toBe(25);
  });

  it("freigegebene Händler bekommen 50 Scans je freigegebener Messe, einmalig", async () => {
    const dan = uid(310);
    await t.member(dan, "Dan");
    const ev = (await t.db.query<{ id: string }>(
      "insert into public.events (odoo_id, name, starts_at, ends_at) values (9013, 'Tracacon Händlertest', now() + interval '3 days', now() + interval '4 days') returning id",
    )).rows[0].id;
    expect((await credit(dan)).balance).toBe(50);
    await t.db.query(
      "insert into public.dealer_approvals (user_id, event_id, name, status, source, decided_at) values ($1, $2, 'Dans Karten', 'approved', 'request', now())",
      [dan, ev],
    );
    expect((await credit(dan)).balance).toBe(100);
    expect((await credit(dan)).balance).toBe(100);
  });

  it("30 Scans jeden Monat, ab dem Monat nach dem Start", async () => {
    // Ben hat noch kein Startguthaben: erst anlegen, dann in den Vormonat verschieben
    await credit(ben);
    await t.db.query("update public.scan_credit_rewards set created_at = now() - interval '40 days' where user_id = $1 and reason = 'start'", [ben]);
    expect((await credit(ben)).balance).toBe(80);
    expect((await credit(ben)).balance).toBe(80);
  });

  it("je 5 bestätigte Karten 1 Scan zurück, aber nie mehr Karten als gescannt", async () => {
    // Ben hat 7 Scans verbraucht
    for (let i = 0; i < 7; i++) await use(ben);
    expect(await confirm(ben, 4)).toBe(73);
    expect(await confirm(ben, 1)).toBe(74);
    // Nur noch 2 Karten zählen (7 gescannt)
    expect(await confirm(ben, 300)).toBe(74);
    expect(await confirm(ben, 50)).toBe(74);
  });

  it("bereits gutgeschriebene 100 Event-Scans bleiben unverändert", async () => {
    const person = uid(304);
    await t.member(person, "Cleo");
    await credit(person);
    const ev = (await t.db.query<{ id: string }>(
      "insert into public.events (odoo_id, name, starts_at, ends_at) values (9002, 'Alt', now(), now()) returning id",
    )).rows[0].id;
    await t.db.query("insert into public.checkins (event_id, user_id) values ($1, $2)", [ev, person]);
    await t.db.query("insert into public.scan_credit_rewards (user_id, reason, ref, amount) values ($1, 'event', $2, 100)", [person, ev]);
    await t.db.query("update public.scan_credit set balance = balance + 100 where user_id = $1", [person]);
    expect((await credit(person)).balance).toBe(150);
    expect((await credit(person)).balance).toBe(150);
  });

  it("nur angemeldet; Tabellen sind nicht direkt lesbar", async () => {
    await expect(t.as(null, "select public.my_scan_credit()")).rejects.toThrow();
    await expect(t.as(ana, "select * from public.scan_credit")).rejects.toThrow(/permission denied/);
    await expect(t.as(ana, "select * from public.scan_credit_rewards")).rejects.toThrow(/permission denied/);
    await expect(t.as(ana, "select public._scan_credit_refresh($1)", [ana])).rejects.toThrow(/permission denied/);
  });
});
