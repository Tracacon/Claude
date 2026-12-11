import { describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

const EVENT = uid(3751);
const OTHER = uid(3752);
const PRIVATE = uid(3753);
const FIRST = uid(3754);
const LATE = uid(3755);
const PROBE = uid(3756);
const USER = uid(3760);
const SECOND_USER = uid(3761);
const A = "a".repeat(64);
const B = "b".repeat(64);
const C = "c".repeat(64);
const D = "d".repeat(64);
const E = "e".repeat(64);
const QR = "a".repeat(24);
const LEGACY_QR = "b".repeat(24);
const PRIVATE_QR = "c".repeat(24);
const STATIONS = ["stationone1", "stationtwo2"] as const;

type Receipt = {
  status: string;
  event_id?: string;
  number?: number | null;
  bucket?: string | null;
  ticket_id?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  first?: boolean;
  challenge_bonus?: boolean;
  station_codes?: string[];
};

async function fixture() {
  const t = await createDb();
  const { db } = t;
  await t.member(USER, "ErstesKonto");
  await t.member(SECOND_USER, "ZweitesKonto");
  await db.query(
    `insert into public.events (id,odoo_id,name,starts_at,ends_at,published) values
      ($1,901,'Echte Probe',now()-interval '2 hours',now()+interval '3 hours',true),
      ($2,902,'Anderer Termin',now()-interval '2 hours',now()+interval '3 hours',true),
      ($3,903,'Nicht veröffentlicht',now()-interval '2 hours',now()+interval '3 hours',false)`,
    [EVENT, OTHER, PRIVATE],
  );
  await db.query("insert into public.checkin_codes (event_id,code) values ($1,$2),($3,$4),($5,$6)",
    [EVENT, QR, OTHER, LEGACY_QR, PRIVATE, PRIVATE_QR]);
  await db.query(
    `insert into public.event_stations (code,event_slug,name,active,opens_at,closes_at) values
      ($1,'das-k','Station eins',true,now()-interval '1 hour',now()+interval '2 hours'),
      ($2,'das-k','Station zwei',true,null,null),
      ('inactive17','das-k','Inaktiv',false,null,null),
      ('tooearly23','das-k','Später',true,now()+interval '1 hour',null),
      ('toolate123','das-k','Vorbei',true,null,now()-interval '1 second'),
      ('foreign123','anders','Anderer Termin',true,null,null),
      ('foreign456','anders','Inaktiver Fremdcode',false,null,null),
      ('foreign789','anders','Abgelaufener Fremdcode',true,null,now()-interval '1 second'),
      ('probe12345',$3,'Interne Probe',true,null,null)`,
    [...STATIONS, `das-k-test-${PROBE}`],
  );
  await db.query(
    `insert into public.event_pass_rounds (id,event_slug,bucket,opens_at,cutoff_at,starts_at,ends_at) values
      ($1,'das-k','early',now()-interval '1 hour',now()+interval '20 minutes',now()+interval '30 minutes',now()+interval '40 minutes'),
      ($2,'das-k','late',now()+interval '50 minutes',now()+interval '1 hour',now()+interval '70 minutes',now()+interval '80 minutes'),
      ($3,$4,'early',now()-interval '1 hour',now()+interval '1 hour',now()+interval '2 hours',now()+interval '3 hours')`,
    [FIRST, LATE, PROBE, `das-k-test-${PROBE}`],
  );

  async function service<T>(call: string, args: unknown[] = []) {
    await db.exec("set role service_role");
    try {
      return (await db.query<{ result: T }>(`select ${call} result`, args)).rows[0].result;
    } finally { await db.exec("reset role"); }
  }

  return {
    ...t, service,
    link: (id: string) => service<string>("public.event_pass_link_event($1)", [id]),
    scan: (kind: string, code: string, hash: string | null, user?: string) =>
      service<Receipt>("public.event_pass_station_scan($1,$2,$3,$4)", [kind, code, hash, user ?? null]),
    state: (hash: string | null, user?: string) =>
      service<Receipt | null>("public.event_pass_visit_state($1,$2)", [hash, user ?? null]),
    attach: (hash: string, user: string) => service<Receipt>("public.event_pass_attach_visit($1,$2)", [hash, user]),
    live: (on: boolean) => db.query("update public.event_pass_ops set live=$1 where event_slug='das-k'", [on]),
  };
}

describe("Messepass-Eintritt an physischen Stationen", () => {
  it("prüft Termine und Stationen, checkt Gäste ohne Los ein und hält Probe und Fremdtermine getrennt", async () => {
    const t = await fixture();
    try {
      await expect(t.as(null, "select public.event_pass_station_scan('station',$1,$2)", [STATIONS[0], A])).rejects.toThrow("permission denied");
      await expect(t.as(USER, "select public.event_pass_link_event($1)", [EVENT])).rejects.toThrow("permission denied");
      await expect(t.as(USER, "select public.event_pass_visit_state($1,$2)", [A, USER])).rejects.toThrow("permission denied");
      await expect(t.as(USER, "select public.event_pass_attach_visit($1,$2)", [A, USER])).rejects.toThrow("permission denied");
      await expect(t.as(USER, "select * from public.event_pass_visits")).rejects.toThrow("permission denied");
      await expect(t.as(USER, "select * from public.event_pass_visit_stations")).rejects.toThrow("permission denied");
      expect(await t.link(PRIVATE)).toBe("unavailable");
      expect(await t.scan("checkin", QR, A)).toEqual({ status: "unmanaged" });
      expect(await t.link(EVENT)).toBe("ok");
      for (const hash of [A, null]) {
        for (const code of ["foreign123", "foreign456", "foreign789", "probe12345", "unknown123"]) {
          expect(await t.scan("station", code, hash)).toEqual({ status: "unmanaged" });
        }
        for (const code of [LEGACY_QR, PRIVATE_QR, "0".repeat(24)]) {
          expect(await t.scan("checkin", code, hash)).toEqual({ status: "unmanaged" });
        }
      }
      expect(await t.scan("station", STATIONS[0], null)).toEqual({ status: "eligible" });
      expect(await t.scan("checkin", QR, null)).toEqual({ status: "eligible" });
      expect(await t.scan("station", "inactive17", null)).toEqual({ status: "invalid" });
      expect(await t.scan("station", "tooearly23", null)).toEqual({ status: "closed" });
      expect((await t.db.query("select * from public.event_pass_visits")).rows).toHaveLength(0);
      expect(await t.scan("station", "inactive17", A)).toEqual({ status: "invalid" });
      expect(await t.scan("station", "tooearly23", A)).toEqual({ status: "closed" });
      expect(await t.scan("station", "toolate123", A)).toEqual({ status: "closed" });
      expect(await t.scan("station", STATIONS[0], A, uid(3777))).toEqual({ status: "invalid" });
      expect(await t.state(A)).toBeNull();

      expect(await t.service("public.event_pass_register($1,$2)", [PROBE, A])).toBe("registered");
      const blank = await t.scan("station", STATIONS[0], A);
      expect(blank).toEqual({ status: "ok", event_id: EVENT, ticket_id: null, number: null,
        bucket: null, starts_at: null, ends_at: null, first: true, challenge_bonus: false });
      expect(await t.state(A)).toEqual({ ...blank, first: undefined });
      expect(await t.state(B)).toBeNull();
      expect((await t.db.query("select * from public.checkins")).rows).toHaveLength(0);
      expect(await t.link(OTHER)).toBe("locked");
      expect(await t.link(EVENT)).toBe("ok");
      await t.db.query("update public.events set published=false where id=$1", [EVENT]);
      expect(await t.scan("station", STATIONS[0], B)).toEqual({ status: "unmanaged" });
      expect(await t.state(A)).toBeNull();
      expect(await t.attach(A, USER)).toEqual({ status: "invalid" });
    } finally { await t.db.close(); }
  });

  it("überlässt Stationsbelohnungen außerhalb der Messe dem bisherigen Ablauf und öffnet den Aushang zwei Stunden früher", async () => {
    const t = await fixture();
    try {
      await t.link(EVENT);
      await t.live(true);
      await t.db.query("update public.events set starts_at=now()+interval '3 hours', ends_at=now()+interval '6 hours' where id=$1", [EVENT]);
      expect(await t.scan("checkin", QR, A)).toEqual({ status: "closed" });
      await t.db.query("update public.events set starts_at=now()+interval '90 minutes' where id=$1", [EVENT]);
      for (const hash of [null, A]) {
        expect(await t.scan("station", STATIONS[0], hash)).toEqual({ status: "unmanaged" });
        expect(await t.scan("station", "toolate123", hash)).toEqual({ status: "unmanaged" });
      }
      expect((await t.as<{ result: { new: boolean } }>(USER,
        "select public.claim_event_station($1) result", [STATIONS[0]])).rows[0].result).toMatchObject({ new: true });

      await t.db.query("update public.event_pass_rounds set opens_at=now()+interval '10 minutes' where id=$1", [FIRST]);
      expect(await t.scan("checkin", QR, null)).toEqual({ status: "eligible" });
      expect(await t.scan("checkin", QR, A)).toMatchObject({ status: "ok", number: null, first: true });
      expect((await t.db.query("select * from public.event_pass_tickets")).rows).toHaveLength(0);

      await t.db.query(
        "update public.events set starts_at=now()-interval '4 hours', ends_at=now()-interval '90 minutes' where id=$1", [EVENT]);
      expect(await t.scan("station", STATIONS[1], B)).toEqual({ status: "unmanaged" });
      expect(await t.scan("checkin", QR, B)).toMatchObject({ status: "ok", number: null, first: true });
      await t.db.query("update public.events set ends_at=now()-interval '3 hours' where id=$1", [EVENT]);
      expect(await t.scan("checkin", QR, C)).toEqual({ status: "closed" });
    } finally { await t.db.close(); }
  });

  it("verbindet mehrere gescannte Stationen und übernimmt nur ein Los und einen Termin-Check-in", async () => {
    const t = await fixture();
    try {
      await t.link(EVENT);
      await t.live(true);
      const first = await t.scan("station", STATIONS[0], A);
      expect(first).toMatchObject({ status: "ok", event_id: EVENT, bucket: "early", number: 1, first: true });
      expect(first.ticket_id).toBeTruthy();
      expect(await t.scan("station", STATIONS[1], A)).toEqual({ ...first, first: false });
      expect(await t.scan("station", STATIONS[0], A)).toEqual({ ...first, first: false });
      expect(await t.scan("checkin", QR, A)).toEqual({ ...first, first: false });
      expect((await t.db.query("select * from public.event_pass_visit_stations")).rows).toHaveLength(2);
      expect(await t.attach(A, USER)).toEqual({ status: "ok", station_codes: [...STATIONS] });
      expect(await t.attach(A, SECOND_USER)).toEqual({ status: "invalid" });
      expect(await t.state(A)).toBeNull();
      expect(await t.state(A, SECOND_USER)).toBeNull();
      expect(await t.state(null, USER)).toMatchObject({ ticket_id: first.ticket_id, bucket: "early", number: 1 });
      expect(await t.scan("station", STATIONS[1], B, USER)).toEqual({ ...first, first: false });
      expect(await t.scan("checkin", QR, A, SECOND_USER)).toEqual({ status: "invalid" });

      const independent = await t.scan("checkin", QR, C, SECOND_USER);
      expect(independent).toMatchObject({ status: "ok", number: 2, ticket_id: expect.any(String), first: true });
      expect((await t.db.query("select event_id,user_id from public.checkins order by user_id")).rows).toEqual([
        { event_id: EVENT, user_id: USER }, { event_id: EVENT, user_id: SECOND_USER },
      ]);
      expect((await t.db.query("select number from public.event_pass_tickets where event_slug='das-k'")).rows).toHaveLength(2);

      await t.db.query("update public.event_pass_rounds set cutoff_at=now()-interval '10 minutes' where id=$1", [FIRST]);
      const between = await t.scan("checkin", QR, D);
      expect(between).toMatchObject({ status: "ok", number: null, first: true });
      await t.db.query("update public.event_pass_rounds set opens_at=now()-interval '5 minutes' where id=$1", [LATE]);
      const late = await t.scan("station", STATIONS[1], D);
      expect(late).toMatchObject({ status: "ok", bucket: "late", number: 1, first: false });
      expect(await t.scan("station", STATIONS[0], B, USER)).toEqual({ ...first, first: false });
      await t.live(false);
      expect(await t.scan("checkin", QR, E)).toMatchObject({ status: "ok", number: null, first: true });
    } finally { await t.db.close(); }
  });

  it("bewahrt beim Verbinden das ursprüngliche Los und zieht kein zuvor ungültig gemachtes Duplikat", async () => {
    const t = await fixture();
    try {
      await t.link(EVENT);
      await t.live(true);
      const original = await t.scan("station", STATIONS[0], A, USER);
      const duplicate = await t.scan("station", STATIONS[1], B);
      expect(duplicate).toMatchObject({ number: 2, bucket: "early" });
      expect(await t.attach(B, USER)).toEqual({ status: "ok", station_codes: [...STATIONS] });
      expect(await t.state(B, USER)).toMatchObject({ ticket_id: original.ticket_id, number: 1 });
      const { rows } = await t.db.query("select number,voided from public.event_pass_tickets order by number");
      expect(rows).toEqual([{ number: 1, voided: false }, { number: 2, voided: true }]);
      const next = await t.scan("checkin", QR, C);
      expect(next).toMatchObject({ number: 3 });

      const prize = uid(3780);
      await t.db.query("update public.event_pass_rounds set cutoff_at=now()-interval '20 minutes',starts_at=now()-interval '10 minutes' where id=$1", [FIRST]);
      await t.db.query("insert into public.event_pass_prizes(id,round_id,name) values ($1,$2,'Probegewinn')", [prize, FIRST]);
      expect(await t.service("public.event_pass_manage_live($1,0,'draw',$2)", [FIRST, prize])).toBe("ok");
      const draw = (await t.db.query<{ id: string; ticket_id: string }>("select id,ticket_id from public.event_pass_draws")).rows[0];
      expect(draw.ticket_id).not.toBe(duplicate.ticket_id);
      expect(await t.service("public.event_pass_manage_live($1,1,'absent',$2)", [FIRST, draw.id])).toBe("ok");
      expect(await t.service("public.event_pass_manage_live($1,2,'absent',(select id from public.event_pass_draws where status='called'))", [FIRST])).toBe("empty");
      // Eine schon auf die Bühne gezogene Nummer darf durch Anmeldung nicht verschwinden.
      expect(await t.attach(C, USER)).toEqual({ status: "locked" });
      expect(await t.state(C)).toMatchObject({ ticket_id: next.ticket_id, number: 3 });
      expect(await t.state(null, USER)).toMatchObject({ ticket_id: original.ticket_id, number: 1 });
    } finally { await t.db.close(); }
  });
});
