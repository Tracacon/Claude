// Händlerkonten aus Odoo (Migration 20261213120000_haendlerkonten.sql).
import { beforeAll, describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const EVENT = uid(5101);
const OTHER = uid(5102);
const shop = uid(5111); // gleiche E-Mail wie bei der Tischbuchung
const priv = uid(5112); // andere E-Mail, bekommt Einladung
const guest = uid(5113);
const tom = uid(5114);
const img = (n: number) => uid(5200 + n);

const sync = async (bookings: { email: string; name: string; partner_id?: number }[]) => {
  await t.db.exec("set role service_role");
  try {
    await t.db.query("select public.sync_dealer_bookings($1)", [JSON.stringify([{ odoo_id: 99101, bookings }])]);
  } finally {
    await t.db.exec("reset role");
  }
};
const isDealer = async (user: string, ev = EVENT) =>
  (await t.as<{ v: boolean }>(user, "select public.is_dealer_for($1) as v", [ev])).rows[0].v;
const badges = async (user: string) =>
  (await t.as<{ b: string[] }>(guest, "select public.profile_badges($1) as b", [user])).rows[0].b;

beforeAll(async () => {
  t = await createDb();
  await t.member(shop, "Hooked");
  await t.member(priv, "Privat");
  await t.member(guest, "Gast");
  await t.member(tom, "Tom");
  await t.db.query("update public.profiles set role = 'team' where id = $1", [tom]);
  await t.db.query(
    `insert into public.events (id, odoo_id, name, starts_at, ends_at, published) values
     ($1, 99101, 'Cardshow', now() + interval '1 day', now() + interval '2 days', true),
     ($2, 99102, 'Andere', now() + interval '1 day', now() + interval '2 days', true)`, [EVENT, OTHER]);
});

describe("Händlerkonten", () => {
  it("Tischbuchung mit gleicher E-Mail macht automatisch zum Händler", async () => {
    expect(await isDealer(shop)).toBe(false);
    await sync([{ email: " Hooked@Example.com ", name: "Hooked Cards", partner_id: 260 }, { email: "fremd@example.com", name: "Fremd" }]);
    expect(await isDealer(shop)).toBe(true);
    expect(await isDealer(shop, OTHER)).toBe(false);
    expect(await isDealer(guest)).toBe(false);
    expect(await badges(shop)).toContain("dealer");
    expect(await badges(guest)).not.toContain("dealer");
    const pub = (await t.as<{ v: { name: string; event: string }[] }>(null, "select public.profile_dealer_events($1) as v", [shop])).rows[0].v;
    expect(pub).toMatchObject([{ name: "Hooked Cards", event: "Cardshow" }]);
    const mine = (await t.as<{ v: unknown }>(shop, "select public.my_dealer_events() as v")).rows[0].v;
    expect(mine).toMatchObject([{ event_id: EVENT, name: "Hooked Cards", odoo_partner_id: 260 }]);
  });

  it("Unbestätigte E-Mail zählt nicht", async () => {
    await t.db.query("update auth.users set email_confirmed_at = null where id = $1", [shop]);
    expect(await isDealer(shop)).toBe(false);
    await t.db.query("update auth.users set email_confirmed_at = now() where id = $1", [shop]);
  });

  it("Buchungen und E-Mails sind für Mitglieder unsichtbar, Abgleich nur für den Server", async () => {
    await expect(t.as(guest, "select * from public.dealer_bookings")).rejects.toThrow();
    await expect(t.as(tom, "select public.sync_dealer_bookings('[]')")).rejects.toThrow();
    const team = (await t.as<{ v: { bookings: Record<string, unknown>[] } }>(tom, "select public.team_dealer_accounts($1) as v", [EVENT])).rows[0].v;
    expect(team.bookings).toEqual([{ name: "Fremd", nickname: null, odoo_partner_id: null }, { name: "Hooked Cards", nickname: "Hooked", odoo_partner_id: 260 }]);
    await expect(t.as(guest, "select public.team_dealer_accounts($1)", [EVENT])).rejects.toThrow(/forbidden/);
  });

  it("Einladungslink vom Team verknüpft ein Konto mit anderer E-Mail, nur einmal", async () => {
    await expect(t.as(guest, "select public.dealer_invite_create($1, 'X')", [EVENT])).rejects.toThrow(/forbidden/);
    const code = (await t.as<{ c: string }>(tom, "select public.dealer_invite_create($1, 'Robin Gi.') as c", [EVENT])).rows[0].c;
    expect(code).toMatch(/^[a-f0-9]{20}$/);
    expect((await t.as<{ v: unknown }>(priv, "select public.dealer_invite_info($1) as v", [code])).rows[0].v)
      .toMatchObject({ name: "Robin Gi.", event: "Cardshow", used: false });
    expect((await t.as<{ r: string }>(priv, "select public.dealer_invite_redeem($1) as r", [code])).rows[0].r).toBe("ok");
    expect(await isDealer(priv)).toBe(true);
    expect((await t.as<{ r: string }>(guest, "select public.dealer_invite_redeem($1) as r", [code])).rows[0].r).toBe("used");
    expect(await isDealer(guest)).toBe(false);
  });

  it("Händler-Challenge nur für Händler des Termins", async () => {
    await t.as(guest, "insert into storage.objects (bucket_id, name) values ('haendler-challenge', $1), ('haendler-vorlagen', $2)",
      [`${guest}/${img(1)}.jpg`, `${guest}/${img(2)}.jpg`]);
    const apply = (user: string, a: string, b: string) =>
      t.as<{ r: string }>(user, "select public.dealer_challenge_apply($1, 3, 'Name', $2, $3, true) as r", [EVENT, a, b]);
    expect((await apply(guest, img(1), img(2))).rows[0].r).toBe("not_dealer");
    await t.as(shop, "insert into storage.objects (bucket_id, name) values ('haendler-challenge', $1), ('haendler-vorlagen', $2)",
      [`${shop}/${img(3)}.jpg`, `${shop}/${img(4)}.jpg`]);
    expect((await apply(shop, img(3), img(4))).rows[0].r).toBe("ok");
  });

  it("Neuer Abgleich ohne die Buchung nimmt den Händlerstatus wieder weg", async () => {
    await sync([{ email: "fremd@example.com", name: "Fremd" }]);
    expect(await isDealer(shop)).toBe(false);
    expect(await isDealer(priv)).toBe(true); // Einladung bleibt
  });
});
