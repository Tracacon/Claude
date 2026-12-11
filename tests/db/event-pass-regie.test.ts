import { describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

describe("Gewinnspiel-Regie", () => {
  it("richtet getrennte echte Runden nur im Entwurf ein und schaltet erst nach Vorbereitung live", async () => {
    const { db, as } = await createDb();
    try {
      await expect(as(null,"select public.event_pass_set_live(true)")).rejects.toThrow("permission denied");
      await expect(as(uid(22),"select public.event_pass_set_live(true)")).rejects.toThrow("permission denied");
      const run = async (call: string, values: unknown[] = []) => (await db.query<{ result: string }>(`select ${call} result`, values)).rows[0].result;
      const schedule = (lateStart: string) => `public.event_pass_save_schedule(
        now()-interval '10 minutes', now()+interval '20 minutes',now()+interval '25 minutes',now()+interval '45 minutes',
        now()+interval '${lateStart}',now()+interval '75 minutes',now()+interval '80 minutes',now()+interval '90 minutes')`;
      const probe = uid(1851);
      await db.query(`insert into public.event_pass_rounds(id,event_slug,bucket,opens_at,cutoff_at,starts_at,ends_at)
        values ($1,$2,'early',now()-interval '1 hour',now()+interval '1 hour',now()+interval '2 hours',now()+interval '3 hours')`,
      [probe,`das-k-test-${probe}`]);
      await db.exec("set role service_role");
      expect(await run("public.event_pass_set_live(true)")).toBe("not_ready");
      expect(await run(schedule("10 minutes"))).toBe("times");
      expect(await run(schedule("50 minutes"))).toBe("ok");
      expect(await run(schedule("55 minutes"))).toBe("ok");
      const pool = (await db.query<{ id: string }>("select id from public.event_pass_rounds where event_slug='das-k' order by bucket")).rows;
      expect(pool).toHaveLength(2);
      const [early,late] = pool;
      const claim = (round: string, hash = "a".repeat(64)) => run("public.event_pass_register_live($1,$2)",[round,hash]);
      const add = (round: string, prize: string) => run("public.event_pass_manage_live($1,0,'add',$2,'Testpreis')",[round,prize]);
      expect(await claim(early.id)).toBe("closed");
      expect(await add(early.id,uid(1852))).toBe("ok");
      expect(await run("public.event_pass_set_live(true)")).toBe("not_ready");
      expect(await add(late.id,uid(1853))).toBe("ok");
      expect(await run("public.event_pass_set_live(true)")).toBe("ok");
      expect(await run(schedule("55 minutes"))).toBe("locked");
      expect(await claim(probe)).toBe("closed");
      expect(await claim(early.id)).toBe("registered");
      expect(await claim(early.id)).toBe("registered");
      expect(await claim(late.id)).toBe("closed");
      expect(await run("public.event_pass_set_live(false)")).toBe("ok");
      expect(await run(schedule("55 minutes"))).toBe("locked");
      expect(await claim(early.id,"b".repeat(64))).toBe("closed");
      expect(await run("public.event_pass_manage_live($1,1,'draw',$2)",[early.id,uid(1852)])).toBe("closed");
      expect(await run("public.event_pass_register($1,$2)",[probe,"b".repeat(64)])).toBe("registered");
      expect((await db.query("select event_slug from public.event_pass_tickets where event_slug='das-k'")).rows).toHaveLength(1);
    } finally { await db.close(); }
  });
});
