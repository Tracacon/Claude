// Händler-Challenge (Migration 20261213090000_haendler_challenge.sql).
import { beforeAll, describe, expect, it } from "vitest";
import { approveBookedDealers, createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const EVENT = uid(4801);
const dealerA = uid(4811);
const dealerB = uid(4812);
const visitor = uid(4813);
const late = uid(4814);
const tom = uid(4815);
const admin = uid(4816);
const next = uid(4817);
const img = (n: number) => uid(4900 + n);

type Board = { dealers: { stand_nr: number; name: string; avatar: string; done: boolean }[]; complete: boolean; bonus_scans: number; awarded_scans: number };

const upload = async (user: string, bucket: string, id: string) =>
  t.as(user, "insert into storage.objects (bucket_id, name) values ($1, $2)", [bucket, `${user}/${id}.jpg`]);
const apply = async (user: string, stand: number, name: string, avatar: string, template: string, consent = true) =>
  (await t.as<{ r: string }>(user, "select public.dealer_challenge_apply($1, $2, $3, $4, $5, $6) as r",
    [EVENT, stand, name, avatar, template, consent])).rows[0].r;
const entryId = async (user: string) =>
  (await t.db.query<{ id: string }>("select id from public.dealer_challenge_entries where user_id = $1", [user])).rows[0].id;
const review = async (user: string, approve: boolean) =>
  (await t.as<{ r: string }>(tom, "select public.dealer_challenge_review($1, $2) as r", [await entryId(user), approve])).rows[0].r;
const code = async (user: string) =>
  (await t.db.query<{ code: string }>(
    "select s.code from public.dealer_challenge_entries d join public.event_stations s on s.id = d.station_id where d.user_id = $1", [user],
  )).rows[0].code;
const claim = async (user: string, c: string) => t.as(user, "select public.claim_event_station($1) as v", [c]);
const board = async (user: string | null) =>
  (await t.as<{ b: Board }>(user, "select public.dealer_challenge_board($1) as b", [EVENT])).rows[0].b;
const badges = async (user: string) =>
  (await t.as<{ b: string[] }>(user, "select public.profile_badges($1) as b", [user])).rows[0].b;

beforeAll(async () => {
  t = await createDb();
  for (const [id, name] of [[dealerA, "Anna"], [dealerB, "Bert"], [visitor, "Vera"], [late, "Lars"], [tom, "Tom"], [admin, "Ida"], [next, "Kira"]]) {
    await t.member(id, name);
  }
  await t.db.query("update public.profiles set role = 'team' where id = $1", [tom]);
  await t.db.query("update public.profiles set role = 'admin' where id = $1", [admin]);
  await t.db.query(
    `insert into public.events (id, odoo_id, name, starts_at, ends_at, published)
     values ($1, 99001, 'Cardshow', now() - interval '1 hour', now() + interval '5 hours', true)`, [EVENT]);
  // Beide haben einen Händlertisch gebucht (Migration 20261213120000_haendlerkonten.sql)
  await t.db.query("insert into public.dealer_bookings (event_id, email, name) values ($1, 'anna@example.com', 'Anna'), ($1, 'bert@example.com', 'Bert')", [EVENT]);
  await approveBookedDealers(t.db);
});

describe("Händler-Challenge", () => {
  it("Anmeldung braucht Zustimmung und beide Bilder im eigenen Ordner", async () => {
    expect(await apply(dealerA, 12, "RoCollector", img(1), img(2), false)).toBe("consent");
    expect(await apply(dealerA, 12, "RoCollector", img(1), img(2))).toBe("photo");
    await upload(dealerA, "haendler-challenge", img(1));
    await upload(dealerA, "haendler-vorlagen", img(2));
    // Fremden Ordner gibt es nicht
    await expect(t.as(dealerB, "insert into storage.objects (bucket_id, name) values ('haendler-vorlagen', $1)",
      [`${dealerA}/${img(3)}.jpg`])).rejects.toThrow();
    expect(await apply(dealerA, 12, "RoCollector", img(1), img(2))).toBe("ok");
    expect((await t.as<{ m: { status: string } }>(dealerA, "select public.dealer_challenge_mine($1) as m", [EVENT])).rows[0].m)
      .toMatchObject({ stand_nr: 12, status: "pending" });
  });

  it("Vorlagen sieht nur der Händler selbst und das Team", async () => {
    const q = "select name from storage.objects where bucket_id = 'haendler-vorlagen'";
    expect((await t.as(dealerA, q)).rows).toHaveLength(1);
    expect((await t.as(tom, q)).rows).toHaveLength(1);
    expect((await t.as(visitor, q)).rows).toHaveLength(0);
  });

  it("Erst nach Freigabe erscheint der Händler, nur das Team gibt frei", async () => {
    expect((await board(null)).dealers).toEqual([]);
    await expect(t.as(dealerA, "select public.dealer_challenge_review($1, true)", [await entryId(dealerA)])).rejects.toThrow(/forbidden/);
    expect(await review(dealerA, true)).toBe("ok");
    expect((await board(null)).dealers).toEqual([
      { stand_nr: 12, name: "RoCollector", avatar: `${dealerA}/${img(1)}.jpg`, done: false },
    ]);
    expect(await code(dealerA)).toMatch(/^[a-f0-9]{12}$/);
  });

  it("Gleicher Stand wird nicht doppelt freigegeben", async () => {
    await upload(dealerB, "haendler-challenge", img(4));
    await upload(dealerB, "haendler-vorlagen", img(5));
    expect(await apply(dealerB, 12, "Bert", img(4), img(5))).toBe("stand_taken");
    expect(await apply(dealerB, 7, "Bert", img(4), img(5))).toBe("ok");
    expect(await review(dealerB, true)).toBe("ok");
  });

  it("Nur eingecheckte Besucher sammeln; wer alle hat, bekommt das Abzeichen", async () => {
    await expect(claim(visitor, await code(dealerA))).rejects.toThrow(/not_checked_in/);
    await t.db.query("insert into public.checkins (event_id, user_id) values ($1, $2)", [EVENT, visitor]);
    await claim(visitor, await code(dealerA));
    let b = await board(visitor);
    expect(b.dealers.map((d) => d.done)).toEqual([false, true]);
    expect(b.complete).toBe(false);
    expect(b).toMatchObject({ bonus_scans: 25, awarded_scans: 0 });
    await claim(visitor, await code(dealerB));
    b = await board(visitor);
    expect(b.complete).toBe(true);
    expect(b.awarded_scans).toBe(25);
    await claim(visitor, await code(dealerB));
    expect((await board(visitor)).awarded_scans).toBe(25);
    expect((await board(null)).awarded_scans).toBe(0);
    const creditBalance = (await t.as<{ balance: number }>(visitor,
      "select (public.my_scan_credit()->>'balance')::integer as balance")).rows[0].balance;
    expect(creditBalance).toBe(100); // 50 Start + 25 Check-in + 25 QR-Challenge

    expect(await badges(visitor)).toContain("dealer_challenge");
    const p = (await t.as<{ p: { stand_nr: number; dealers: unknown[] } }>(visitor,
      "select public.dealer_challenge_progress($1) as p", [await code(dealerB)])).rows[0].p;
    expect(p).toMatchObject({ stand_nr: 7, complete: true });
    expect(p.dealers).toHaveLength(2);
  });

  it("Bonus ist admin-only; spätere Änderungen wirken nur auf neue Abschlüsse", async () => {
    const q = "select public.set_dealer_challenge_scan_bonus($1, $2) as ok";
    await expect(t.as(null, q, [EVENT, 31])).rejects.toThrow(/permission denied/);
    await expect(t.as(tom, q, [EVENT, 31])).rejects.toThrow(/forbidden/);
    await expect(t.as(next, q, [EVENT, 31])).rejects.toThrow(/forbidden/);
    await expect(t.as(admin, q, [EVENT, 501])).rejects.toThrow(/invalid_scan_bonus/);
    expect((await t.as<{ ok: boolean }>(admin, q, [EVENT, 31])).rows[0].ok).toBe(true);
    expect(await board(visitor)).toMatchObject({ bonus_scans: 31, awarded_scans: 25 });
    await t.db.query("insert into public.checkins (event_id, user_id) values ($1, $2)", [EVENT, next]);
    await claim(next, await code(dealerA));
    await claim(next, await code(dealerB));
    expect(await board(next)).toMatchObject({ complete: true, awarded_scans: 31 });
    await t.as(admin, q, [EVENT, 0]);
    await t.db.query("insert into public.checkins (event_id, user_id) values ($1, $2)", [EVENT, late]);
    await claim(late, await code(dealerA));
    await claim(late, await code(dealerB));
    expect(await board(late)).toMatchObject({ complete: true, bonus_scans: 0, awarded_scans: 0 });
    await t.as(admin, q, [EVENT, 25]);
    await claim(late, await code(dealerB));
    expect(await board(late)).toMatchObject({ complete: true, bonus_scans: 25, awarded_scans: 0 });
  });

  it("Zurückziehen nimmt den Händler raus und schaltet den QR-Code ab", async () => {
    const c = await code(dealerB);
    const r = (await t.as<{ r: { avatar: string } }>(dealerB, "select public.dealer_challenge_withdraw($1) as r", [EVENT])).rows[0].r;
    expect(r.avatar).toBe(`${dealerB}/${img(4)}.jpg`);
    expect((await board(null)).dealers.map((d) => d.stand_nr)).toEqual([12]);
    await expect(claim(late, c)).rejects.toThrow(/station_invalid/);
    // Wer fertig war, behält das Abzeichen
    expect(await badges(visitor)).toContain("dealer_challenge");
  });

  it("Mitglieder sehen die Tabellen nicht direkt", async () => {
    expect((await t.as(visitor, "select * from public.dealer_challenge_entries")).rows).toEqual([]);
    expect((await t.as(visitor, "select * from public.dealer_challenge_done")).rows).toEqual([]);
  });
});
