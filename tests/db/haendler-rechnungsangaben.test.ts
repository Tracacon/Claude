// Rechnungsangaben der Händler (Migration 20261220090000_haendler_rechnungsangaben.sql).
import { beforeAll, describe, expect, it } from "vitest";
import { approveBookedDealers, createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const EVENT = uid(6301);
const shop = uid(6311);
const other = uid(6312);
const guest = uid(6313);

const save = async (who: string, a: (string | null)[]) =>
  (await t.as<{ v: string }>(who, "select public.dealer_profile_billing_save($1,$2,$3,$4,$5,$6,$7) as v", a)).rows[0].v;
const ok = ["Max Muster", "Musterstr. 1", "70173", "Stuttgart", "Deutschland", "+49 711 123", null];

beforeAll(async () => {
  t = await createDb();
  await t.member(shop, "Hooked");
  await t.member(other, "Andere");
  await t.member(guest, "Gast");
  await t.db.query(
    `insert into public.events (id, odoo_id, name, starts_at, ends_at, published) values
     ($1, 99711, 'New Year Cardshow', now() + interval '20 days', now() + interval '20 days 8 hours', true)`, [EVENT]);
  await t.db.exec("set role service_role");
  try {
    await t.db.query("select public.sync_dealer_bookings($1)", [JSON.stringify([
      { odoo_id: 99711, bookings: [{ email: "hooked@example.com", name: "Hooked Cards", partner_id: 270 }] },
    ])]);
  } finally {
    await t.db.exec("reset role");
  }
  await approveBookedDealers(t.db);
});

describe("Rechnungsangaben", () => {
  it("braucht Händlerkonto und Profil", async () => {
    expect(await save(guest, ok)).toBe("not_dealer");
    expect(await save(shop, ok)).toBe("no_profile");
    await t.as(shop, "select public.dealer_profile_save('Hooked Cards', 'Text', 'https://hooked.example', '{pokemon}', '{singles}', null)");
  });

  it("Pflichtfelder, USt-IdNr. freiwillig, Länge", async () => {
    expect(await save(shop, ["", ...ok.slice(1)])).toBe("bill_missing");
    expect(await save(shop, [...ok.slice(0, 5), " ", null])).toBe("bill_missing");
    expect(await save(shop, [...ok.slice(0, 3), "x".repeat(61), ...ok.slice(4)])).toBe("bill_long");
    expect(await save(shop, ok)).toBe("ok");
    expect(await save(shop, [...ok.slice(0, 6), "DE123456789"])).toBe("ok");
  });

  it("nur der Händler selbst liest seine Angaben, nicht die Händlerleiste", async () => {
    const mine = (await t.as<{ v: Record<string, string> }>(shop, "select public.dealer_profile_billing() as v")).rows[0].v;
    expect(mine).toMatchObject({ name: "Max Muster", vat: "DE123456789", phone: "+49 711 123" });
    expect((await t.as<{ v: unknown }>(other, "select public.dealer_profile_billing() as v")).rows[0]?.v ?? null).toBeNull();
    const board = JSON.stringify((await t.as<{ v: unknown }>(guest, "select public.event_stand_infos($1) as v", [EVENT])).rows[0].v);
    expect(board).not.toContain("Musterstr");
    expect(board).not.toContain("+49 711");
  });
});
