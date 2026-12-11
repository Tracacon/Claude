// Händlerprofil (Migration 20261214090000_haendlerprofil.sql): Reiter „Händler“ im Profil.
import { beforeAll, describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const NEXT = uid(5301);
const PAST = uid(5302);
const HIDDEN = uid(5303);
const shop = uid(5311);
const guest = uid(5312);
const visitor = uid(5313);
const tom = uid(5314);
const STATION = uid(5321);

type Overview = {
  event_id: string;
  event: string;
  name: string;
  odoo_partner_id: number | null;
  shop: { name: string; tcgs: string[] } | null;
  challenge: { status: string; stand_nr: number; avatar: string; claims: number | null } | null;
}[];

const overview = async (viewer: string | null) =>
  (await t.as<{ v: Overview }>(viewer, "select public.profile_dealer_overview($1) as v", [shop])).rows[0].v;
const challenge = async (viewer: string | null) => (await overview(viewer)).find((e) => e.event_id === NEXT)!.challenge;

beforeAll(async () => {
  t = await createDb();
  await t.member(shop, "Hooked");
  await t.member(guest, "Gast");
  await t.member(visitor, "Vera");
  await t.member(tom, "Tom");
  await t.db.query("update public.profiles set role = 'team' where id = $1", [tom]);
  const details = JSON.stringify({ dealers: [{ name: "Hooked Cards", logo_url: null, tcgs: ["pokemon", "onepiece"], other: null, products: ["singles"], link_url: null, link_label: null }] });
  await t.db.query(
    `insert into public.events (id, odoo_id, name, starts_at, ends_at, published, details) values
     ($1, 99301, 'New Year Cardshow', now() + interval '20 days', now() + interval '20 days 8 hours', true, $4),
     ($2, 99302, 'Herbstmesse', now() - interval '60 days', now() - interval '60 days' + interval '8 hours', true, '{}'),
     ($3, 99303, 'Geheim', now() + interval '40 days', now() + interval '40 days 8 hours', false, '{}')`,
    [NEXT, PAST, HIDDEN, details],
  );
  await t.db.exec("set role service_role");
  try {
    await t.db.query("select public.sync_dealer_bookings($1)", [JSON.stringify([
      { odoo_id: 99301, bookings: [{ email: "hooked@example.com", name: "Hooked Cards", partner_id: 260 }] },
      { odoo_id: 99302, bookings: [{ email: "hooked@example.com", name: "Hooked Cards", partner_id: 260 }] },
      { odoo_id: 99303, bookings: [{ email: "hooked@example.com", name: "Hooked Cards" }] },
    ])]);
  } finally {
    await t.db.exec("reset role");
  }
  await t.db.query("insert into public.event_stations (id, name, abzeichen) values ($1, 'Stand 3 · Hooked Cards', 'Hooked Cards')", [STATION]);
  await t.db.query(
    `insert into public.dealer_challenge_entries (event_id, user_id, stand_nr, display_name, avatar_id, template_id, status, station_id)
     values ($1, $2, 3, 'Hooked Cards', $3, $4, 'pending', $5)`,
    [NEXT, shop, uid(5331), uid(5332), STATION],
  );
  await t.db.query("insert into public.event_station_claims (station_id, user_id) values ($1, $2), ($1, $3)", [STATION, visitor, guest]);
});

describe("Händlerprofil", () => {
  it("zeigt allen die veröffentlichten Messen mit Buchungsname, Odoo-Kontakt und Sortiment", async () => {
    const pub = await overview(null);
    expect(pub.map((e) => e.event)).toEqual(["New Year Cardshow", "Herbstmesse"]);
    expect(pub[0]).toMatchObject({ name: "Hooked Cards", odoo_partner_id: 260, shop: { name: "Hooked Cards", tcgs: ["pokemon", "onepiece"] } });
    expect(pub[1].shop).toBeNull();
    expect(JSON.stringify(pub)).not.toContain("@");
  });

  it("Challenge-Anmeldung: wartend nur für den Händler selbst und das Team sichtbar", async () => {
    expect((await challenge(guest))).toBeNull();
    expect((await challenge(shop))).toMatchObject({ status: "pending", stand_nr: 3, claims: 2 });
    expect((await challenge(tom))).toMatchObject({ status: "pending" });
  });

  it("freigegebener Charakter ist öffentlich, die Abzeichen-Zahl nicht", async () => {
    await t.db.query("update public.dealer_challenge_entries set status = 'approved' where user_id = $1", [shop]);
    expect((await challenge(guest))).toMatchObject({ status: "approved", stand_nr: 3, avatar: expect.stringMatching(/\.jpg$/), claims: null });
    expect((await challenge(shop))).toMatchObject({ claims: 2 });
  });

  it("unveröffentlichte Messen sieht nur der Händler selbst", async () => {
    expect((await overview(guest)).map((e) => e.event)).not.toContain("Geheim");
    expect((await overview(shop)).map((e) => e.event)).toContain("Geheim");
  });

  it("privates Profil: Fremde sehen nichts", async () => {
    await t.db.query("update public.profiles set profile_visibility = 'followers' where id = $1", [shop]);
    expect(await overview(guest)).toEqual([]);
    expect((await overview(shop)).length).toBe(3);
    await t.db.query("update public.profiles set profile_visibility = 'public' where id = $1", [shop]);
  });
});
