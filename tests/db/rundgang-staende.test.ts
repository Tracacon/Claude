// Händlerstände im 3D-Rundgang (Migration 20261215090000_rundgang_staende.sql).
import { beforeAll, describe, expect, it } from "vitest";
import { approveBookedDealers, createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const EVENT = uid(6101);
const HIDDEN = uid(6102);
const shop = uid(6111);
const invited = uid(6112);
const guest = uid(6113);

type Row = { nickname: string; odoo_partner_id: number | null; stand_nr: number | null; shop_name: string | null; logo: string | null; listings: number };
const shops = async (viewer: string | null, event = EVENT) =>
  (await t.as<{ v: Row[] }>(viewer, "select public.event_stand_shops($1) as v", [event])).rows[0].v;

beforeAll(async () => {
  t = await createDb();
  await t.member(shop, "Hooked");
  await t.member(invited, "Slab");
  await t.member(guest, "Gast");
  await t.db.query(
    `insert into public.events (id, odoo_id, name, starts_at, ends_at, published) values
     ($1, 99601, 'New Year Cardshow', now() + interval '20 days', now() + interval '20 days 8 hours', true),
     ($2, 99602, 'Geheim', now() + interval '40 days', now() + interval '40 days 8 hours', false)`,
    [EVENT, HIDDEN],
  );
  await t.db.exec("set role service_role");
  try {
    await t.db.query("select public.sync_dealer_bookings($1)", [JSON.stringify([
      { odoo_id: 99601, bookings: [
        { email: "hooked@example.com", name: "Hooked Cards", partner_id: 260 },
        { email: "niemand@example.com", name: "Ohne Konto", partner_id: 87 },
      ] },
      { odoo_id: 99602, bookings: [{ email: "hooked@example.com", name: "Hooked Cards", partner_id: 260 }] },
    ])]);
  } finally {
    await t.db.exec("reset role");
  }
  await t.db.query("insert into public.dealer_invites (code, event_id, name, used_by) values ('abc123abc123abc123', $1, 'Slabline', $2)", [EVENT, invited]);
  await approveBookedDealers(t.db);
  await t.db.query(
    `insert into public.dealer_challenge_entries (event_id, user_id, stand_nr, display_name, avatar_id, template_id, status)
     values ($1, $2, 21, 'Slabline', $3, $4, 'approved')`,
    [EVENT, invited, uid(6131), uid(6132)],
  );
});

describe("Händlerstände im Rundgang", () => {
  it("liefert Händlerkonten des Termins mit Odoo-Kontakt oder Challenge-Stand, ohne E-Mail und Buchungsnamen", async () => {
    const rows = await shops(null);
    expect(rows).toEqual([
      { nickname: "Hooked", odoo_partner_id: 260, stand_nr: null, shop_name: null, logo: null, listings: 0 },
      { nickname: "Slab", odoo_partner_id: null, stand_nr: 21, shop_name: null, logo: null, listings: 0 },
    ]);
    expect(JSON.stringify(rows)).not.toMatch(/@|Ohne Konto|Hooked Cards/);
  });

  it("zeigt Shop-Name, Logo und die Zahl der aktiven Inserate", async () => {
    await t.as(shop, "insert into storage.objects (bucket_id, name) values ('haendler-logos', $1)", [`${shop}/${uid(6141)}.jpg`]);
    await t.as(shop, "select public.dealer_profile_save('Hooked Cards', null, null, '{}', '{}', $1)", [uid(6141)]);
    await t.db.query(
      `insert into public.listings (owner_id, title, tcg, price_cents, status) values
       ($1, 'Glurak ex', 'pokemon', 1500, 'active'), ($1, 'Pikachu', 'pokemon', 500, 'active'), ($1, 'Verkauft', 'pokemon', 500, 'done')`,
      [shop],
    );
    await t.db.query("update public.listings set status = 'done' where owner_id = $1 and title = 'Verkauft'", [shop]);
    expect((await shops(guest))[0]).toEqual({ nickname: "Hooked", odoo_partner_id: 260, stand_nr: null, shop_name: "Hooked Cards", logo: `${shop}/${uid(6141)}.jpg`, listings: 2 });
  });

  it("private Profile und unveröffentlichte Termine bleiben verborgen", async () => {
    expect(await shops(null, HIDDEN)).toEqual([]);
    expect(await shops(shop, HIDDEN)).toEqual([]);
    await t.db.query("update public.profiles set profile_visibility = 'followers' where id = $1", [shop]);
    expect((await shops(guest)).map((r) => r.nickname)).toEqual(["Slab"]);
    expect((await shops(shop)).map((r) => r.nickname)).toEqual(["Hooked", "Slab"]);
  });

  it("darf mehrmals ausgeführt werden", async () => {
    const { readFileSync } = await import("node:fs");
    await t.db.exec(readFileSync("supabase/migrations/20261215090000_rundgang_staende.sql", "utf8"));
  });
});
