import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

const EVENT = uid(5511);
const OTHER = uid(5512);
const ANNA = uid(5521);
const BEN = uid(5522);
const CARLA = uid(5523);
const UNCHECKED = uid(5524);
const EVENT_CODE = "a".repeat(24);
const OTHER_CODE = "b".repeat(24);
const GUEST = "c".repeat(64);
const STATION = "eventtrade01";
let t: Awaited<ReturnType<typeof createDb>>;

type Roster = { status: string; available_until?: string; people?: { id: string; nickname: string }[] };
const checkIn = (person: string, code: string) => t.as(person, "select public.check_in($1)", [code]);
async function roster(person: string | null, event = EVENT) {
  return (await t.as<{ result: Roster }>(person, "select public.event_trade_roster($1, 1) result", [event])).rows[0].result;
}
async function set(person: string | null, visible: boolean, event = EVENT) {
  return (await t.as<{ result: string }>(person, "select public.event_trade_set_presence($1, $2) result", [event, visible])).rows[0].result;
}
async function chat(person: string | null, other: string, event = EVENT) {
  return (await t.as<{ result: string }>(person, "select public.event_trade_open_chat($1, $2) result", [event, other])).rows[0].result;
}

beforeAll(async () => {
  t = await createDb();
  for (const [id, nick] of [[ANNA, "AnnaTrade"], [BEN, "BenTrade"], [CARLA, "CarlaTrade"], [UNCHECKED, "NoCheckin"]]) await t.member(id, nick);
  await t.db.query(`insert into public.events (id, odoo_id, name, starts_at, ends_at)
    values ($1, 5511, 'Event Trade', now()-interval '1 hour', now()+interval '2 hours'),
           ($2, 5512, 'Other Event', now()-interval '1 hour', now()+interval '2 hours')`, [EVENT, OTHER]);
  await t.db.query("insert into public.checkin_codes (event_id, code) values ($1, $2), ($3, $4)", [EVENT, EVENT_CODE, OTHER, OTHER_CODE]);
  await t.db.query("insert into public.event_stations (event_slug, code, name, active) values ('das-k', $1, 'Test', true)", [STATION]);
  await t.db.query("select public.event_pass_link_event($1)", [EVENT]);
});
afterAll(async () => { await t?.db.close(); });

describe("explicit on-site trading presence", () => {
  it("exposes only the availability of the feature, not attendance data", async () => {
    const available = async (actor: string | null, id: string) => (await t.as<{ result: boolean }>(
      actor, "select public.event_trade_available($1) result", [id])).rows[0].result;
    expect(await available(null, EVENT)).toBe(true);
    expect(await available(UNCHECKED, EVENT)).toBe(true);
    expect(await available(null, uid(5555))).toBe(false);
    expect(await available(UNCHECKED, uid(5555))).toBe(false);
    await t.db.query("update public.events set published=false where id=$1", [EVENT]);
    expect(await available(null, EVENT)).toBe(false);
    expect(await available(UNCHECKED, EVENT)).toBe(false);
    await t.db.query("update public.events set published=true, starts_at=now()+interval '1 hour' where id=$1", [EVENT]);
    expect(await available(null, EVENT)).toBe(false);
    expect(await available(UNCHECKED, EVENT)).toBe(false);
    await t.db.query("update public.events set starts_at=now()-interval '1 hour' where id=$1", [EVENT]);
  });

  it("denies anonymous and unchecked clients or direct access to membership data", async () => {
    await expect(roster(null)).rejects.toThrow("permission denied");
    await expect(set(null, true)).rejects.toThrow("permission denied");
    await expect(chat(null, BEN)).rejects.toThrow("permission denied");
    await expect(t.as(ANNA, "select * from public.event_trade_presence")).rejects.toThrow("permission denied");
    await expect(t.as(ANNA, "select public._event_trade_visible($1, $2)", [EVENT, BEN])).rejects.toThrow("permission denied");
    await expect(t.as(ANNA, "insert into public.checkins (event_id, user_id) values ($1, $2)", [EVENT, ANNA])).rejects.toThrow("permission denied");
    expect(await roster(UNCHECKED)).toEqual({ status: "checkin" });
    expect(await set(UNCHECKED, true)).toBe("checkin");
    await expect(chat(UNCHECKED, BEN)).rejects.toThrow("event_trade_unavailable");
  });

  it("uses the verified station check-in after guest linking, without creating a Tausch entry or changing any raffle ticket", async () => {
    await checkIn(ANNA, EVENT_CODE);
    await t.db.query("select public.event_pass_station_scan('station', $1, $2)", [STATION, GUEST]);
    expect(await roster(BEN)).toEqual({ status: "checkin" });
    expect(await roster(ANNA)).toEqual({ status: "ready", available_until: null, people: [] });
    const passBefore = (await t.db.query("select ticket_id from public.event_pass_visits where browser_hash=$1", [GUEST])).rows;
    expect(passBefore).toEqual([{ ticket_id: null }]);
    await t.db.query("select public.event_pass_attach_visit($1, $2)", [GUEST, BEN]);
    expect(await roster(BEN)).toEqual({ status: "ready", available_until: null, people: [] });
    expect((await roster(ANNA)).people).toEqual([]);
    expect(await set(BEN, true)).toBe("ready");
    expect((await roster(ANNA)).people).toEqual([{ id: BEN, nickname: "BenTrade" }]);
    expect((await roster(BEN)).people).toEqual([]);
    expect((await t.db.query("select ticket_id from public.event_pass_visits where browser_hash=$1", [GUEST])).rows).toEqual(passBefore);
    expect((await t.db.query("select id from public.event_pass_tickets")).rows).toEqual([]);
    expect(await roster(UNCHECKED)).toEqual({ status: "checkin" });
    await expect(chat(ANNA, BEN, OTHER)).rejects.toThrow("event_trade_unavailable");
    const id = await chat(ANNA, BEN);
    expect(id).toBeTruthy();
    expect(await chat(ANNA, BEN)).toBe(id);
    expect((await t.db.query("select id from public.messages")).rows).toEqual([]);
  });

  it("enforces follow/privacy and blocks in both directions, including at the chat button", async () => {
    await checkIn(CARLA, EVENT_CODE);
    await checkIn(CARLA, OTHER_CODE);
    expect(await set(CARLA, true, OTHER)).toBe("ready");
    expect((await roster(ANNA)).people).toEqual([{ id: BEN, nickname: "BenTrade" }]);
    await t.db.query("update public.profiles set profile_visibility='followers' where id=$1", [BEN]);
    expect((await roster(ANNA)).people).toEqual([]);
    await expect(chat(ANNA, BEN)).rejects.toThrow("event_trade_unavailable");
    await t.db.query("insert into public.follows (follower_id, following_id, status) values ($1, $2, 'pending')", [ANNA, BEN]);
    expect((await roster(ANNA)).people).toEqual([]);
    await t.db.query("update public.follows set status='accepted' where follower_id=$1 and following_id=$2", [ANNA, BEN]);
    expect((await roster(ANNA)).people).toEqual([{ id: BEN, nickname: "BenTrade" }]);
    expect((await roster(CARLA)).people).toEqual([]);
    for (const [blocker, blocked] of [[ANNA, BEN], [BEN, ANNA]]) {
      await t.db.query("insert into public.blocks (blocker_id, blocked_id) values ($1, $2)", [blocker, blocked]);
      expect((await roster(ANNA)).people).toEqual([]);
      await expect(chat(ANNA, BEN)).rejects.toThrow("event_trade_unavailable");
      await t.db.query("delete from public.blocks where blocker_id=$1 and blocked_id=$2", [blocker, blocked]);
    }
  });

  it("expires after at most an hour, caps at the event end, and lets participants revoke immediately or later", async () => {
    const expiry = async () => (await t.db.query<{ capped: boolean }>(
      `select s.available_until <= now()+interval '1 hour'
               and s.available_until <= e.ends_at as capped
         from public.event_trade_presence s join public.events e on e.id=s.event_id
        where s.event_id=$1 and s.user_id=$2`, [EVENT, BEN])).rows[0]?.capped;
    expect(await expiry()).toBe(true);
    await t.db.query("update public.event_trade_presence set available_until=now()-interval '1 second' where event_id=$1 and user_id=$2", [EVENT, BEN]);
    expect((await roster(ANNA)).people).toEqual([]);
    await expect(chat(ANNA, BEN)).rejects.toThrow("event_trade_unavailable");
    await t.db.query("update public.events set ends_at=now()+interval '20 minutes' where id=$1", [EVENT]);
    expect(await set(BEN, true)).toBe("ready");
    expect(await expiry()).toBe(true);
    expect(await set(BEN, false)).toBe("withdrawn");
    expect((await roster(ANNA)).people).toEqual([]);
    await expect(chat(ANNA, BEN)).rejects.toThrow("event_trade_unavailable");
    expect(await set(BEN, true)).toBe("ready");
    await t.db.query("update public.events set published=false where id=$1", [EVENT]);
    expect(await roster(ANNA)).toEqual({ status: "inactive" });
    await t.db.query("update public.events set published=true, ends_at=now()-interval '1 second' where id=$1", [EVENT]);
    expect(await roster(ANNA)).toEqual({ status: "inactive" });
    await expect(chat(ANNA, BEN)).rejects.toThrow("event_trade_unavailable");
    expect(await set(BEN, false)).toBe("withdrawn");
    expect(await expiry()).toBeUndefined();
  });

  it("can reapply independently with table grants closed and data preserved", async () => {
    await t.db.exec(readFileSync("supabase/migrations/20261223140000_event_trade_presence.sql", "utf8"));
    expect((await t.db.query<{ user_id: string }>("select user_id from public.event_trade_presence")).rows).toEqual([{ user_id: CARLA }]);
    await expect(t.as(CARLA, "delete from public.event_trade_presence")).rejects.toThrow("permission denied");
  });
});
