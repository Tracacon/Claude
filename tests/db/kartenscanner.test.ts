// KI-Kartenscanner: Tagesgrenze (Migration 20261206140000, Grenzen aus 20261206150000).
import { beforeAll, describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const ana = uid(201);
const ben = uid(202);

const claim = async (user: string) => (await t.as<{ v: number }>(user, "select public.claim_card_scan() as v")).rows[0].v;
const left = async (user: string) => (await t.as<{ v: number }>(user, "select public.my_card_scans_left() as v")).rows[0].v;

beforeAll(async () => {
  t = await createDb();
  await t.member(ana, "Ana");
  await t.member(ben, "Ben");
});

describe("Kartenscanner: Tagesgrenze", () => {
  it("zählt Scans pro Mitglied und meldet, wie viele noch frei sind", async () => {
    expect(await left(ana)).toBe(200);
    expect(await claim(ana)).toBe(199);
    expect(await claim(ana)).toBe(198);
    expect(await left(ana)).toBe(198);
    expect(await left(ben)).toBe(200);
  });

  it("nach 200 Scans ist für heute Schluss", async () => {
    await t.db.query("update public.card_scans set scans = 199 where user_id = $1", [ana]);
    expect(await claim(ana)).toBe(0);
    await expect(claim(ana)).rejects.toThrow(/scan_limit_reached/);
    expect(await claim(ben)).toBe(199);
  });

  it("gemeinsame Grenze für alle: 2000 Scans am Tag", async () => {
    await t.db.query("update public.card_scans set scans = 2000 - 200 where user_id = $1", [ben]);
    await expect(claim(ben)).rejects.toThrow(/scan_busy/);
  });

  it("nur angemeldet; die Zähler selbst sind nicht lesbar", async () => {
    await expect(t.as(null, "select public.claim_card_scan()")).rejects.toThrow();
    await expect(t.as(ana, "select * from public.card_scans")).rejects.toThrow(/permission denied/);
  });
});
