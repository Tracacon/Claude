// Messe-Stationen: besondere QR-Codes (Migration 20261212090000_messe_stationen.sql).
import { beforeAll, describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const ana = uid(401);
const ben = uid(402);
const tom = uid(403);

type View = {
  name: string; new: boolean; claimed: boolean; scans: number; stempel: boolean; abzeichen: string | null;
  golden: boolean; preis: string | null; stamps: { name: string; done: boolean }[];
};
const claim = async (user: string, code: string) =>
  (await t.as<{ v: View }>(user, "select public.claim_event_station($1) as v", [code])).rows[0].v;
const status = async (user: string, code: string) =>
  (await t.as<{ v: View | null }>(user, "select public.event_station_status($1) as v", [code])).rows[0].v;
const balance = async (user: string) =>
  (await t.as<{ v: { balance: number } }>(user, "select public.my_scan_credit() as v")).rows[0].v.balance;
const station = async (fields: Record<string, unknown>) => {
  const cols = Object.keys(fields);
  const sql = `insert into public.event_stations (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")}) returning code`;
  return (await t.as<{ code: string }>(tom, sql, Object.values(fields))).rows[0].code;
};

beforeAll(async () => {
  t = await createDb();
  await t.member(ana, "Ana");
  await t.member(ben, "Ben");
  await t.member(tom, "Tom");
  await t.db.query("update public.profiles set role = 'team' where id = $1", [tom]);
});

describe("Messe-Stationen", () => {
  it("Team legt Stationen an, Mitglieder dürfen das nicht", async () => {
    const code = await station({ name: "Tracacon-Stand", scans: 50 });
    expect(code).toMatch(/^[a-f0-9]{12}$/);
    await expect(t.as(ana, "insert into public.event_stations (name) values ('Fake')")).rejects.toThrow();
    expect((await t.as(ana, "select * from public.event_stations")).rows).toEqual([]);
    expect((await t.as(ana, "select * from public.event_station_claims")).rows).toEqual([]);
  });

  it("Scan-Bonus gibt es einmal je Mitglied", async () => {
    const code = await station({ name: "Bonus", scans: 50 });
    expect(await balance(ana)).toBe(50);
    const first = await claim(ana, code);
    expect(first).toMatchObject({ name: "Bonus", new: true, claimed: true, scans: 50 });
    expect(await balance(ana)).toBe(100);
    expect(await claim(ana, code.toUpperCase())).toMatchObject({ new: false, claimed: true });
    expect(await balance(ana)).toBe(100);
  });

  it("Stempel-Rallye zählt mit, Abzeichen erscheint im Profil", async () => {
    const a = await station({ name: "Stand A", stempel: true });
    await station({ name: "Stand B", stempel: true });
    const c = await station({ name: "Stand C", stempel: true, abzeichen: "Das K 2026" });
    await claim(ben, a);
    const v = await claim(ben, c);
    expect(v.stamps).toEqual([
      { name: "Stand A", done: true }, { name: "Stand B", done: false }, { name: "Stand C", done: true },
    ]);
    expect(v.abzeichen).toBe("Das K 2026");
    const badges = (await t.as<{ v: string[] }>(null, "select public.profile_badges($1) as v", [ben])).rows[0].v;
    expect(badges).toEqual(["founder", "Das K 2026"]);
  });

  it("Goldenes Ticket: nur der Erste bekommt es und sieht den Preis", async () => {
    const code = await station({ name: "Goldenes Ticket", max_claims: 1, preis: "Booster-Display am Stand abholen" });
    expect(await status(ana, code)).toMatchObject({ golden: true, preis: null, claimed: false });
    expect(await claim(ana, code)).toMatchObject({ new: true, preis: "Booster-Display am Stand abholen" });
    await expect(claim(ben, code)).rejects.toThrow(/station_gone/);
    expect(await status(ben, code)).toMatchObject({ preis: null, claimed: false });
  });

  it("Zeitfenster, abgeschaltete und unbekannte Codes", async () => {
    const later = await station({ name: "Später", opens_at: new Date(Date.now() + 3600_000).toISOString() });
    const over = await station({ name: "Vorbei", closes_at: new Date(Date.now() - 1000).toISOString() });
    const off = await station({ name: "Aus", active: false });
    await expect(claim(ana, later)).rejects.toThrow(/station_not_open/);
    await expect(claim(ana, over)).rejects.toThrow(/station_closed/);
    await expect(claim(ana, off)).rejects.toThrow(/station_invalid/);
    await expect(claim(ana, "gibtsnicht1")).rejects.toThrow(/station_invalid/);
    expect(await status(ana, off)).toBeNull();
  });

  it("nur angemeldet", async () => {
    const code = await station({ name: "Gast" });
    await expect(t.as(null, "select public.claim_event_station($1)", [code])).rejects.toThrow();
    await expect(t.as(null, "select public.event_station_status($1)", [code])).rejects.toThrow();
  });
});
