// KI-Kartenscanner: Tagesgrenze (Migration 20261206140000).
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
    expect(await left(ana)).toBe(30);
    expect(await claim(ana)).toBe(29);
    expect(await claim(ana)).toBe(28);
    expect(await left(ana)).toBe(28);
    expect(await left(ben)).toBe(30);
  });

  it("nach 30 Scans ist für heute Schluss", async () => {
    while ((await left(ana)) > 0) await claim(ana);
    await expect(claim(ana)).rejects.toThrow(/scan_limit_reached/);
    expect(await claim(ben)).toBe(29);
  });

  it("gemeinsame Grenze für alle: 1000 Scans am Tag", async () => {
    await t.db.query(
      "update public.card_scans set scans = 1000 - 30 where user_id = $1", [ben],
    );
    await expect(claim(ben)).rejects.toThrow(/scan_busy/);
  });

  it("nur angemeldet; die Zähler selbst sind nicht lesbar", async () => {
    await expect(t.as(null, "select public.claim_card_scan()")).rejects.toThrow();
    await expect(t.as(ana, "select * from public.card_scans")).rejects.toThrow(/permission denied/);
  });
});
