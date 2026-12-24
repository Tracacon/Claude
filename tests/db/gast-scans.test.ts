// Gratis-Scans ohne Konto (Migration 20261224090000_gratis_scans_gaeste.sql).
import { beforeAll, describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const g = (n: number) => n.toString(16).padStart(64, "0");

async function service(sql: string, params: unknown[]) {
  await t.db.exec("set role service_role");
  try {
    return (await t.db.query<{ v: number }>(sql, params)).rows[0].v;
  } finally {
    await t.db.exec("reset role");
  }
}
const claim = (guest: string, net: string | null = null) => service("select public.claim_guest_scan($1, $2) as v", [guest, net]);
const refund = (guest: string) => service("select public.refund_guest_scan($1) as v", [guest]);
const left = (guest: string | null) => service("select public.guest_scans_left($1) as v", [guest]);

beforeAll(async () => {
  t = await createDb();
  await t.member(uid(701), "Gast");
});

describe("Gratis-Scans ohne Konto", () => {
  it("10 Scans je Browser, danach Schluss, andere Browser unberührt", async () => {
    expect(await left(null)).toBe(10);
    for (let i = 9; i >= 0; i--) expect(await claim(g(1))).toBe(i);
    await expect(claim(g(1))).rejects.toThrow(/guest_scan_empty/);
    expect(await left(g(1))).toBe(0);
    expect(await claim(g(2))).toBe(9);
  });

  it("nicht erkannte Karten kosten nichts, aber nur 30 Versuche", async () => {
    for (let i = 0; i < 30; i++) {
      expect(await claim(g(3))).toBe(9);
      if (i < 29) expect(await refund(g(3))).toBe(10);
    }
    expect(await refund(g(3))).toBe(0);
    await expect(claim(g(3))).rejects.toThrow(/guest_scan_empty/);
    expect(await refund(g(99))).toBe(10);
  });

  it("Tagesgrenzen je Anschluss (50, an Messetagen 1500) und für alle, ohne dem Gast einen Scan zu nehmen", async () => {
    await claim(g(4), g(500));
    await t.db.query("update public.guest_scan_days set scans = 49 where network = $1", [g(500)]);
    expect(await claim(g(4), g(500))).toBe(8);
    await expect(claim(g(5), g(500))).rejects.toThrow(/guest_scan_busy/);
    // Weder unveröffentlichte noch andere Tage heben die Grenze an
    const event = (id: number, from: string, to: string, published: boolean) => t.db.query(
      "insert into public.events (odoo_id, name, starts_at, ends_at, published) values ($1, 'Messe', now() + $2::interval, now() + $3::interval, $4)",
      [id, from, to, published]);
    await event(9701, "0", "0", false);
    await event(9702, "3 days", "4 days", true);
    await event(9703, "-4 days", "-3 days", true);
    await expect(claim(g(5), g(500))).rejects.toThrow(/guest_scan_busy/);
    await event(9704, "0", "0", true);
    expect(await claim(g(4), g(500))).toBe(7);
    await t.db.query("update public.guest_scan_days set scans = 1500 where network = $1", [g(500)]);
    await expect(claim(g(5), g(500))).rejects.toThrow(/guest_scan_busy/);
    expect(await left(g(5))).toBe(10);
    expect(await claim(g(5), g(501))).toBe(9);
    await t.db.query("update public.guest_scan_days set scans = 3000 where network = ''");
    await expect(claim(g(6), g(501))).rejects.toThrow(/guest_scan_busy/);
    expect(await left(g(6))).toBe(10);
    // Mitglieder merken davon nichts
    const member = await t.as<{ v: number }>(uid(701), "select public.claim_card_scan() as v");
    expect(member.rows[0].v).toBe(199);
    await t.db.query("update public.guest_scan_days set scans = 5 where network = ''");
  });

  it("räumt alte Einträge auf", async () => {
    await t.db.query("insert into public.guest_scans (guest_hash, used, last_at) values ($1, 10, now() - interval '181 days')", [g(7)]);
    await t.db.query("insert into public.guest_scan_days (day, network, scans) values (current_date - 5, $1, 3)", [g(502)]);
    await claim(g(8));
    expect(await left(g(7))).toBe(10);
    expect((await t.db.query("select 1 from public.guest_scan_days where network = $1", [g(502)])).rows).toHaveLength(0);
  });

  it("weder Gäste noch Mitglieder kommen direkt an Tabellen und Funktionen", async () => {
    for (const who of [null, uid(701)]) {
      for (const sql of ["select * from public.guest_scans", "select * from public.guest_scan_days",
        `select public.claim_guest_scan('${g(9)}', null)`, `select public.refund_guest_scan('${g(9)}')`, `select public.guest_scans_left('${g(9)}')`]) {
        await expect(t.as(who, sql)).rejects.toThrow(/permission denied/);
      }
    }
    await expect(claim("abc")).rejects.toThrow(/invalid_guest/);
  });

  it("Datei darf mehrmals laufen", async () => {
    const { readFileSync } = await import("node:fs");
    await t.db.exec(readFileSync("supabase/migrations/20261224090000_gratis_scans_gaeste.sql", "utf8"));
    expect(await left(g(1))).toBe(0);
  });
});
