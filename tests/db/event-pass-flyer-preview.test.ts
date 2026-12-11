import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

describe("Preisvorschau im Messepass", () => {
  it("veröffentlicht durch die Migration bestehende und neue Preise nicht automatisch", async () => {
    const { db, as } = await createDb();
    try {
      const round = uid(1800), first = uid(1801), second = uid(1802);
      await db.query(`insert into public.event_pass_rounds (id,event_slug,bucket,opens_at,cutoff_at,starts_at,ends_at)
        values ($1,'das-k','early',now(),now()+interval '20 minutes',now()+interval '21 minutes',now()+interval '25 minutes')`, [round]);
      await db.query("insert into public.event_pass_prizes(id,round_id,name) values($1,$2,'Nicht freigegeben')", [first, round]);
      await db.exec(readFileSync("supabase/migrations/20261211200000_event_pass_flyer.sql", "utf8"));
      await db.query("insert into public.event_pass_prizes(id,round_id,name) values($1,$2,'Bestätigter Booster')", [second, round]);
      expect((await db.query("select name from public.event_pass_prizes where flyer_visible")).rows).toEqual([]);
      await expect(as(null, "update public.event_pass_prizes set flyer_visible=true")).rejects.toThrow("permission denied");
      await db.query("update public.event_pass_prizes set flyer_visible=true where id=$1", [second]);
      expect((await db.query("select name from public.event_pass_prizes where flyer_visible")).rows).toEqual([{ name: "Bestätigter Booster" }]);
    } finally { await db.close(); }
  });
});
