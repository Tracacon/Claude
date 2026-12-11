import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

describe("Eventpass", () => {
  it("isolates entry pools, rejects repeat entries, closes on time, and redraws only the unclaimed prize", async () => {
    const t = await createDb();
    const { db } = t;
    try {
      const morning = uid(501), late = uid(502), first = uid(503), second = uid(504);
      await db.query(
        `insert into public.event_pass_rounds (id,event_slug,bucket,opens_at,cutoff_at,starts_at,ends_at)
        values ($1,'test','early',now()-interval '2 hours',now()+interval '20 minutes',now()+interval '21 minutes',now()+interval '25 minutes'),
               ($2,'test','late',now()-interval '1 hour',now()+interval '1 hour',now()+interval '2 hours',now()+interval '3 hours')`,
        [morning, late],
      );
      await expect(t.as(null, "select * from public.event_pass_tickets")).rejects.toThrow("permission denied");
      await expect(t.as(uid(1), "select public.event_pass_manage($1, 0, 'draw', $2)", [morning, first])).rejects.toThrow("permission denied");
      await expect(t.as(null, "select public.event_pass_register($1, $2)", [morning, "a".repeat(64)])).rejects.toThrow("permission denied");
      await db.exec("set role service_role");
      const register = async (round: string, c: string) => (await db.query<{ result: string }>(
        "select public.event_pass_register($1,$2) result", [round, c.repeat(64)]
      )).rows[0].result;
      const manage = async (round: string, rev: number, op: string, id: string, name?: string) =>
        (await db.query<{ result: string }>("select public.event_pass_manage($1,$2,$3,$4,$5) result",
          [round, rev, op, id, name ?? null])).rows[0].result;
      expect(await register(morning, "a")).toBe("registered");
      expect(await register(morning, "a")).toBe("registered");
      expect(await register(late, "a")).toBe("registered");
      expect(await register(morning, "b")).toBe("registered");
      expect(await register(late, "c")).toBe("registered");
      const count = await db.query<{ browser_hash: string; round_id: string }>("select browser_hash,round_id from public.event_pass_tickets order by browser_hash");
      expect(count.rows.map(r => [r.browser_hash[0],r.round_id])).toEqual([["a",morning],["b",morning],["c",late]]);
      expect(await manage(morning,0,"add",first,"First prize")).toBe("ok");
      expect(await manage(morning,1,"add",second,"Other prize")).toBe("ok");
      expect(await manage(morning,2,"draw",first)).toBe("closed");

      await db.query("update public.event_pass_rounds set cutoff_at=now()-interval '10 minutes', starts_at=now()-interval '5 minutes' where id=$1", [morning]);
      expect(await register(morning,"d")).toBe("closed");
      expect(await manage(morning,2,"draw",first)).toBe("ok");
      expect(await manage(morning,2,"draw",first)).toBe("stale");
      expect(await manage(morning,3,"draw",second)).toBe("active");
      const current = async () => (await db.query<{ id: string; ticket_id: string; prize_id: string }>(
        "select id,ticket_id,prize_id from public.event_pass_draws where round_id=$1 and status='called'", [morning])).rows[0];
      const draw = await current();
      expect(draw.prize_id).toBe(first);
      expect(await manage(late,0,"claimed",draw.id)).toBe("stale");
      expect(await manage(morning,3,"absent",draw.id)).toBe("ok");
      expect(await manage(morning,3,"absent",draw.id)).toBe("stale");
      expect(await manage(morning,4,"draw",second)).toBe("active");
      const replacement = await current();
      expect(replacement.prize_id).toBe(first);
      expect(replacement.ticket_id).not.toBe(draw.ticket_id);
      expect(await manage(morning,4,"claimed",replacement.id)).toBe("ok");
      expect(await manage(morning,5,"draw",first)).toBe("no_prize");
      expect(await manage(morning,5,"draw",second)).toBe("empty");
      expect((await db.query("select * from public.event_pass_draws where round_id=$1", [late])).rows).toEqual([]);
    } finally {
      await db.close();
    }
  });

  it("can reapply the migration without losing data and numbers real and rehearsal pools independently", async () => {
    const { db } = await createDb();
    try {
      const probe = uid(601), real = uid(602), hash = "a".repeat(64);
      await db.query(
        `insert into public.event_pass_rounds (id,event_slug,bucket,opens_at,cutoff_at,starts_at,ends_at)
        values ($1,$3,'early',now()-interval '2 hours',now()+interval '20 minutes',now()+interval '21 minutes',now()+interval '25 minutes'),
               ($2,'das-k','early',now()-interval '2 hours',now()+interval '20 minutes',now()+interval '21 minutes',now()+interval '25 minutes')`,
        [probe, real, `das-k-test-${probe}`],
      );
      const register = (round: string, browser: string) => db.query("select public.event_pass_register($1,$2)", [round, browser]);
      await register(probe, hash);
      await register(probe, "b".repeat(64));
      await db.exec(readFileSync("supabase/migrations/20261211180000_event_pass.sql", "utf8"));
      await register(real, hash);
      await register(real, hash);
      const { rows } = await db.query<{ round_id: string; number: number }>(
        "select round_id, number from public.event_pass_tickets order by round_id, number"
      );
      expect(rows.map(r => [r.round_id, Number(r.number)])).toEqual([[probe, 1], [probe, 2], [real, 1]]);
    } finally {
      await db.close();
    }
  });
});
