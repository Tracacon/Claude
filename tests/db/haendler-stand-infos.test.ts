// Hallenplan mit Händlerleiste (Migration 20261216120000_haendler_stand_infos.sql).
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { approveBookedDealers, createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const EVENT = uid(6201);
const HIDDEN = uid(6202);
const shop = uid(6211);
const guest = uid(6213);

type Row = Record<string, unknown> & { nickname: string };
const infos = async (viewer: string | null, event = EVENT) =>
  (await t.as<{ v: Row[] }>(viewer, "select public.event_stand_infos($1) as v", [event])).rows[0].v;
const save = async (who: string, city: string | null, address: string | null) =>
  (await t.as<{ v: string }>(who, "select public.dealer_profile_place_save($1, $2) as v", [city, address])).rows[0].v;

beforeAll(async () => {
  t = await createDb();
  await t.member(shop, "Hooked");
  await t.member(guest, "Gast");
  await t.db.query(
    `insert into public.events (id, odoo_id, name, starts_at, ends_at, published) values
     ($1, 99701, 'New Year Cardshow', now() + interval '20 days', now() + interval '20 days 8 hours', true),
     ($2, 99702, 'Geheim', now() + interval '40 days', now() + interval '40 days 8 hours', false)`,
    [EVENT, HIDDEN],
  );
  await t.db.exec("set role service_role");
  try {
    await t.db.query("select public.sync_dealer_bookings($1)", [JSON.stringify([
      { odoo_id: 99701, bookings: [{ email: "hooked@example.com", name: "Hooked Cards", partner_id: 260 }] },
      { odoo_id: 99702, bookings: [{ email: "hooked@example.com", name: "Hooked Cards", partner_id: 260 }] },
    ])]);
  } finally {
    await t.db.exec("reset role");
  }
  await approveBookedDealers(t.db);
});

describe("Händlerleiste unter dem Hallenplan", () => {
  it("Ort und Shop-Adresse brauchen ein Händlerkonto und ein gespeichertes Händlerprofil", async () => {
    expect(await save(guest, "Stuttgart", null)).toBe("not_dealer");
    expect(await save(shop, "Stuttgart", null)).toBe("no_profile");
    await t.as(shop, "select public.dealer_profile_save('Hooked Cards', 'Seit 2019 dabei.', 'https://hooked.example', '{pokemon}', '{singles}', null)");
    expect(await save(shop, "x".repeat(61), null)).toBe("city");
    expect(await save(shop, null, "x".repeat(121))).toBe("address");
    expect(await save(shop, " Stuttgart ", "Musterstraße 1, 70173 Stuttgart")).toBe("ok");
    expect((await t.as<{ v: unknown }>(shop, "select public.dealer_profile_place() as v")).rows[0].v)
      .toEqual({ city: "Stuttgart", shop_address: "Musterstraße 1, 70173 Stuttgart" });
  });

  it("liefert die eigenen Angaben des Händlers, ohne E-Mail und Buchungsnamen", async () => {
    const rows = await infos(null);
    expect(rows).toEqual([{
      nickname: "Hooked", odoo_partner_id: 260, stand_nr: null, shop_name: "Hooked Cards", logo: null, listings: 0,
      about: "Seit 2019 dabei.", link_url: "https://hooked.example", city: "Stuttgart",
      shop_address: "Musterstraße 1, 70173 Stuttgart", tcgs: ["pokemon"], products: ["singles"], note: null,
    }]);
    expect(JSON.stringify(rows)).not.toMatch(/@/);
  });

  it("„Das bringe ich mit“ für diese Messe geht vor dem allgemeinen Sortiment", async () => {
    await t.as(shop, "select public.dealer_event_offer_save($1, '{onepiece}', '{}', 'Viele japanische Karten')", [EVENT]);
    expect((await infos(guest))[0]).toMatchObject({ tcgs: ["onepiece"], products: ["singles"], note: "Viele japanische Karten" });
  });

  it("leere Angaben entfernen Ort und Adresse wieder", async () => {
    expect(await save(shop, "", " ")).toBe("ok");
    expect((await infos(null))[0]).toMatchObject({ city: null, shop_address: null });
  });

  it("private Profile und unveröffentlichte Termine bleiben verborgen", async () => {
    expect(await infos(null, HIDDEN)).toEqual([]);
    await t.db.query("update public.profiles set profile_visibility = 'followers' where id = $1", [shop]);
    expect(await infos(guest)).toEqual([]);
    expect((await infos(shop)).map((r) => r.nickname)).toEqual(["Hooked"]);
  });

  it("darf mehrmals ausgeführt werden", async () => {
    await t.db.exec(readFileSync("supabase/migrations/20261216120000_haendler_stand_infos.sql", "utf8"));
  });
});
