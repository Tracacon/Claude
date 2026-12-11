import { expect, it } from "vitest";
import { createDb, uid } from "./helpers";

it("legt den Abschlussbonus einmal in die richtige Runde; Haupt- und Nachziehung entfernen beide Einträge", async () => {
  const t = await createDb();
  const { db } = t;
  const [event, otherEvent, early, late, probe, dealer, member, delayed, other, prize, secondPrize] =
    Array.from({ length: 11 }, (_, i) => uid(5300 + i));
  const hashes = ["a", "b", "c", "d", "e"].map(x => x.repeat(64));
  const qr = "c".repeat(24);
  type Receipt = { ticket_id: string; number: number; challenge_bonus: boolean };
  async function service<T>(expr: string, args: unknown[]) {
    await db.exec("set role service_role");
    try {
      return (await db.query<{ value: T }>(`select ${expr} as value`, args)).rows[0].value;
    } finally { await db.exec("reset role"); }
  }
  const state = (hash: string, user: string | null = null) =>
    service<Receipt>("public.event_pass_visit_state($1,$2)", [hash, user]);
  const scan = (hash: string, user: string | null = null) =>
    service<Receipt>("public.event_pass_station_scan('checkin',$1,$2,$3)", [qr, hash, user]);
  const drawEntries = (round: string) => service<string[]>(
    "array(select ticket_id from public._event_pass_draw_entries($1) order by ticket_id)", [round],
  );
  const manage = (revision: number, action: string, id: string, name: string | null = null) =>
    service<string>("public.event_pass_manage_live($1,$2,$3,$4,$5)", [early, revision, action, id, name]);
  try {
    await t.member(dealer, "TestHaendler");
    await t.member(member, "FrueherAbschluss");
    await t.member(delayed, "SpaeterAbschluss");
    await t.member(other, "FremderAbschluss");
    await db.query(
      `insert into public.events (id, odoo_id, name, starts_at, ends_at, published) values
        ($1, 96001, 'Test', now()-interval '2 hours', now()+interval '5 hours', true),
        ($2, 96002, 'Anderer Termin', now()-interval '2 hours', now()+interval '5 hours', true)`, [event, otherEvent],
    );
    await db.query("insert into public.checkin_codes (event_id,code) values ($1,$2)", [event, qr]);
    await db.query(
      `insert into public.event_pass_rounds (id,event_slug,bucket,opens_at,cutoff_at,starts_at,ends_at) values
        ($1,'das-k','early',now()-interval '2 hours',now()+interval '30 min',now()+interval '1 hour',now()+interval '2 hours'),
        ($2,'das-k','late',now()+interval '3 hours',now()+interval '4 hours',now()+interval '4 hours',now()+interval '5 hours'),
        ($3,'das-k-test-separate','early',now()-interval '2 hours',now()+interval '2 hours',now()+interval '2 hours',now()+interval '3 hours')`,
      [early, late, probe],
    );
    expect(await service<string>("public.event_pass_link_event($1)", [event])).toBe("ok");
    await db.exec("update public.event_pass_ops set live=true where event_slug='das-k'");
    await expect(t.as(member, "select * from public._event_pass_draw_entries($1)", [early])).rejects.toThrow("permission denied");
    await expect(t.as(null, "select public._event_pass_challenge_bonus($1,$2)", [early, member])).rejects.toThrow("permission denied");

    const normal = await scan(hashes[0]);
    const bonus = await scan(hashes[1], member);
    const missed = await scan(hashes[2], delayed);
    const wrong = await scan(hashes[3], other);
    expect(bonus.challenge_bonus).toBe(false);
    await db.query(
      `with stations as (
        insert into public.event_stations (code,name) values ('dealerbonus42','Händler-Challenge') returning id
      )
      insert into public.dealer_challenge_entries (event_id,user_id,stand_nr,display_name,avatar_id,template_id,status,station_id)
        select $1,$2,42,'Händler',$2,$2,'approved',id from stations`, [event, dealer],
    );
    await t.as(member, "select public.claim_event_station('dealerbonus42')");
    expect(await state(hashes[1], member)).toMatchObject({
      ticket_id: bonus.ticket_id, number: bonus.number, challenge_bonus: true,
    });
    expect(await state(hashes[0])).toMatchObject({ number: normal.number, challenge_bonus: false });

    // Gleichheit mit Annahmeschluss ist zu spät; der Fremdtermin zählt auch mit gültigem Los nicht.
    await db.query(
      `insert into public.dealer_challenge_done (event_id,user_id,created_at)
        select $1,$2,r.cutoff_at from public.event_pass_rounds r where r.id=$3
        union all select $4::uuid,$5::uuid,now()`, [event, delayed, early, otherEvent, other],
    );
    expect((await state(hashes[2], delayed)).challenge_bonus).toBe(false);
    expect((await state(hashes[3], other)).challenge_bonus).toBe(false);
    const actual = await drawEntries(early);
    const sort = (ids: string[]) => ids.sort();
    expect(actual).toEqual(sort([normal.ticket_id, bonus.ticket_id, bonus.ticket_id, missed.ticket_id, wrong.ticket_id]));
    expect(await drawEntries(late)).toEqual([]);
    await service("public.event_pass_register($1,$2)", [probe, hashes[4]]);
    expect(await drawEntries(probe)).toHaveLength(1);

    // Beide Gewinnspiel-Aktionen durch die echte Regie-Funktion. Zunächst
    // bleiben nur zwei Nummern im Topf, damit der Nachtest nicht vom Zufall abhängt.
    await db.query("update public.event_pass_tickets set voided=true where id in ($1,$2)", [missed.ticket_id, wrong.ticket_id]);
    await db.query(
      `update public.event_pass_rounds
        set cutoff_at=now(),starts_at=now() where id=$1`, [early],
    );
    expect(await manage(0, "add", prize, "Booster")).toBe("ok");
    expect(await manage(1, "add", secondPrize, "Einzelkarte")).toBe("ok");
    expect(await manage(2, "draw", prize)).toBe("ok");
    const getDraw = async () => (await db.query<{ id: string; ticket_id: string }>(
      "select id,ticket_id from public.event_pass_draws where round_id=$1 and status='called'", [early],
    )).rows[0];
    const first = await getDraw();
    const remaining = await drawEntries(early);
    expect(remaining).toEqual(first.ticket_id === bonus.ticket_id ? [normal.ticket_id] : [bonus.ticket_id, bonus.ticket_id]);
    expect(await manage(3, "absent", first.id)).toBe("ok");
    const redraw = await getDraw();
    expect(redraw.ticket_id).not.toBe(first.ticket_id);
    expect(await drawEntries(early)).toEqual([]);
    expect(await manage(4, "claimed", redraw.id)).toBe("ok");
    expect(await manage(5, "draw", secondPrize)).toBe("empty");
    expect((await db.query("select id from public.event_pass_tickets where round_id=$1", [early])).rows).toHaveLength(4);
  } finally { await db.close(); }
});
