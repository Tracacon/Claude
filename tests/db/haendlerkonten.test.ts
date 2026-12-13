// Händlerkonten (Migration 20261213120000_haendlerkonten.sql) und Freigabe durch das Team (20261216090000_haendler_freigabe.sql).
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
const decide = async (team: string, user: string, approve: boolean, ev = EVENT) =>
  (await t.as<{ r: string }>(team, "select public.team_dealer_decide($1, $2, $3) as r", [user, ev, approve])).rows[0].r;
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
  it("Tischbuchung mit gleicher E-Mail ist nur ein Hinweis: Händler erst nach Freigabe durch das Team", async () => {
    expect(await isDealer(shop)).toBe(false);
    await sync([{ email: " Hooked@Example.com ", name: "Hooked Cards", partner_id: 260 }, { email: "fremd@example.com", name: "Fremd" }]);
    expect(await isDealer(shop)).toBe(false);
    expect(await badges(shop)).not.toContain("dealer");
    await expect(decide(shop, shop, true)).rejects.toThrow(/forbidden/);
    expect(await decide(tom, guest, true)).toBe("invalid"); // ohne Antrag und ohne Buchung gibt es nichts freizugeben
    expect(await decide(tom, shop, true)).toBe("ok");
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

  it("Antrag „Händler werden“: erst Besucher, Team sieht den Antrag mit Hinweis und gibt frei oder lehnt ab", async () => {
    const request = async (user: string, ev: string, name: string, note = "") =>
      (await t.as<{ r: string }>(user, "select public.dealer_request($1, $2, $3) as r", [ev, name, note])).rows[0].r;
    await expect(t.as(null, "select public.dealer_request($1, 'X', '')", [EVENT])).rejects.toThrow();
    expect(await request(guest, EVENT, "")).toBe("name");
    expect(await request(guest, uid(5199), "Gast-Shop")).toBe("event");
    expect(await request(shop, EVENT, "Hooked Cards")).toBe("approved");
    expect(await request(guest, EVENT, "Gast-Shop", "Bitte freischalten")).toBe("ok");
    expect(await isDealer(guest)).toBe(false);
    expect((await t.as<{ v: unknown }>(guest, "select public.my_dealer_requests() as v")).rows[0].v)
      .toMatchObject([{ event_id: EVENT, name: "Gast-Shop", status: "pending" }]);
    await expect(t.as(guest, "select public.team_dealer_requests()")).rejects.toThrow(/forbidden/);
    await expect(t.as(guest, "select * from public.dealer_approvals")).rejects.toThrow();
    const pending = (await t.as<{ v: Record<string, unknown>[] }>(tom, "select public.team_dealer_requests() as v")).rows[0].v;
    expect(pending).toMatchObject([{ user_id: guest, event_id: EVENT, nickname: "Gast", name: "Gast-Shop", note: "Bitte freischalten", booking: null }]);
    expect(JSON.stringify(pending)).not.toContain("@");
    expect(await decide(tom, guest, false)).toBe("ok");
    expect(await isDealer(guest)).toBe(false);
    expect(await request(guest, EVENT, "Gast-Shop")).toBe("rejected");
    expect(await decide(tom, guest, true)).toBe("ok");
    expect(await isDealer(guest)).toBe(true);
    expect(await badges(guest)).toContain("dealer");
    // Freigabe zurücknehmen: wieder Besucher
    expect(await decide(tom, guest, false)).toBe("ok");
    expect(await isDealer(guest)).toBe(false);
    expect(await badges(guest)).not.toContain("dealer");
  });

  it("Buchungen und E-Mails sind für Mitglieder unsichtbar, Abgleich nur für den Server", async () => {
    await expect(t.as(guest, "select * from public.dealer_bookings")).rejects.toThrow();
    await expect(t.as(tom, "select public.sync_dealer_bookings('[]')")).rejects.toThrow();
    const team = (await t.as<{ v: { bookings: Record<string, unknown>[] } }>(tom, "select public.team_dealer_accounts($1) as v", [EVENT])).rows[0].v;
    expect(team.bookings).toEqual([
      { name: "Fremd", nickname: null, odoo_partner_id: null, user_id: null, status: null },
      { name: "Hooked Cards", nickname: "Hooked", odoo_partner_id: 260, user_id: shop, status: "approved" },
    ]);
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

  it("Freigabe bleibt, bis das Team sie zurücknimmt (auch wenn die Buchung aus dem Abgleich verschwindet)", async () => {
    await sync([{ email: "fremd@example.com", name: "Fremd" }]);
    expect(await isDealer(shop)).toBe(true);
    expect(await decide(tom, shop, false)).toBe("ok");
    expect(await isDealer(shop)).toBe(false);
    expect(await isDealer(priv)).toBe(true); // Einladung bleibt
  });
});
