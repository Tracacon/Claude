// Händlerprofil (Migrationen 20261214090000_haendlerprofil.sql und 20261214120000_haendler_shop.sql): Reiter „Händler“ im Profil.
import { beforeAll, describe, expect, it } from "vitest";
import { approveBookedDealers, createDb, uid } from "./helpers";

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
  offer?: { tcgs: string[]; products: string[]; note: string | null } | null;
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
  await approveBookedDealers(t.db);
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

  it("Händler pflegt Logo, Name, Beschreibung und Sortiment; andere dürfen das nicht", async () => {
    const save = (user: string, name: string, link: string | null, logo: string | null) =>
      t.as<{ r: string }>(user, "select public.dealer_profile_save($1, $2, $3, $4, $5, $6) as r",
        [name, " Seit 2019 dabei ", link, ["onepiece", "pokemon", "quatsch"], ["graded"], logo]).then((r) => r.rows[0].r);
    expect(await save(guest, "Fake Shop", null, null)).toBe("not_dealer");
    expect(await save(shop, "", null, null)).toBe("name");
    expect(await save(shop, "Hooked Cards", "http://unsicher.example", null)).toBe("link");
    expect(await save(shop, "Hooked Cards", null, uid(5341))).toBe("logo"); // nicht hochgeladen
    await t.as(shop, "insert into storage.objects (bucket_id, name) values ('haendler-logos', $1)", [`${shop}/${uid(5341)}.jpg`]);
    await expect(t.as(guest, "insert into storage.objects (bucket_id, name) values ('haendler-logos', $1)", [`${shop}/${uid(5342)}.jpg`])).rejects.toThrow();
    expect(await save(shop, "Hooked Cards", "https://hooked.example/shop", uid(5341))).toBe("ok");
    const card = (await t.as<{ v: Record<string, unknown> }>(null, "select public.profile_dealer_shop($1) as v", [shop])).rows[0].v;
    expect(card).toEqual({ shop_name: "Hooked Cards", about: "Seit 2019 dabei", link_url: "https://hooked.example/shop",
      logo: `${shop}/${uid(5341)}.jpg`, tcgs: ["pokemon", "onepiece"], products: ["graded"] });
    // Ohne neues Logo bleibt das alte stehen
    expect(await save(shop, "Hooked", null, null)).toBe("ok");
    expect((await t.as<{ v: { logo: string; shop_name: string } }>(guest, "select public.profile_dealer_shop($1) as v", [shop])).rows[0].v)
      .toMatchObject({ shop_name: "Hooked", logo: `${shop}/${uid(5341)}.jpg` });
    expect((await t.as<{ v: unknown }>(guest, "select public.profile_dealer_shop($1) as v", [guest])).rows[0].v).toBeNull();
    await expect(t.as(guest, "select * from public.dealer_profiles")).rejects.toThrow();
  });

  it("„Das bringe ich mit“ je Messe: nur für eigene Messen, erscheint im Profil", async () => {
    const offer = (user: string, ev: string, tcgs: string[], note: string) =>
      t.as<{ r: string }>(user, "select public.dealer_event_offer_save($1, $2, $3, $4) as r", [ev, tcgs, ["sealed"], note]).then((r) => r.rows[0].r);
    expect(await offer(guest, NEXT, ["pokemon"], "x")).toBe("not_dealer");
    expect(await offer(shop, NEXT, ["lorcana", "pokemon"], " Messe-Rabatt auf Displays ")).toBe("ok");
    const next = (await overview(guest)).find((e) => e.event_id === NEXT)!;
    expect(next.offer).toEqual({ tcgs: ["pokemon", "lorcana"], products: ["sealed"], note: "Messe-Rabatt auf Displays" });
    expect((await overview(guest)).find((e) => e.event_id === PAST)!.offer).toBeNull();
    // Alles leer = Eintrag weg
    expect((await t.as<{ r: string }>(shop, "select public.dealer_event_offer_save($1, '{}', '{}', '') as r", [NEXT])).rows[0].r).toBe("ok");
    expect((await overview(guest)).find((e) => e.event_id === NEXT)!.offer).toBeNull();
  });

  it("Team probiert die Händler-Ansicht aus: darf speichern, bleibt für andere unsichtbar", async () => {
    expect((await t.as<{ r: string }>(tom, "select public.dealer_profile_save('Team Testshop', null, null, '{pokemon}', '{}', null) as r")).rows[0].r).toBe("ok");
    expect((await t.as<{ r: string }>(tom, "select public.dealer_event_offer_save($1, '{pokemon}', '{singles}', 'Test') as r", [NEXT])).rows[0].r).toBe("ok");
    expect((await t.as<{ v: { shop_name: string } }>(tom, "select public.profile_dealer_shop($1) as v", [tom])).rows[0].v).toMatchObject({ shop_name: "Team Testshop" });
    expect((await t.as<{ v: Record<string, unknown> }>(tom, "select public.my_dealer_offers() as v")).rows[0].v)
      .toEqual({ [NEXT]: { tcgs: ["pokemon"], products: ["singles"], note: "Test" } });
    // Für andere: kein Händlerprofil, kein Abzeichen, keine Messen
    expect((await t.as<{ v: unknown }>(guest, "select public.profile_dealer_shop($1) as v", [tom])).rows[0].v).toBeNull();
    expect((await t.as<{ v: unknown[] }>(guest, "select public.profile_dealer_overview($1) as v", [tom])).rows[0].v).toEqual([]);
    expect((await t.as<{ b: string[] }>(guest, "select public.profile_badges($1) as b", [tom])).rows[0].b).not.toContain("dealer");
    // Normale Mitglieder weiterhin nicht
    expect((await t.as<{ r: string }>(guest, "select public.dealer_event_offer_save($1, '{pokemon}', '{}', 'x') as r", [NEXT])).rows[0].r).toBe("not_dealer");
    expect((await t.as<{ v: unknown }>(guest, "select public.my_dealer_offers() as v")).rows[0].v).toEqual({});
  });
});
