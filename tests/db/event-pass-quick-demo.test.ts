import { afterEach, describe, expect, it, vi } from "vitest";
import { createDemoProbe } from "@/lib/event-pass/actions";
import { claimCode, demoGuestHashes } from "@/lib/event-pass/data";
import { createDb, uid } from "./helpers";

const mocks = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), redirect: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next-intl/server", () => ({ getLocale: async () => "de" }));
vi.mock("@/lib/auth", () => ({ getMyProfile: async () => ({ role: "team", nickname: "Probe" }) }));
vi.mock("@/i18n/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/service", () => ({
  hasServiceKey: () => true,
  serviceClient: () => ({ from: mocks.from, rpc: mocks.rpc }),
}));

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("Schnellprobe der Bühnenziehung", () => {
  it.each([false, true])("isoliert vier Testgäste und zwei Preise bzw. räumt bei einem Fehler auf (%s)", async failPrizeInsert => {
    vi.stubEnv("EVENT_PASS_ENABLED", "false");
    const { db } = await createDb();
    try {
      const real = uid(1700);
      await db.query(`insert into public.event_pass_rounds (id,event_slug,bucket,opens_at,cutoff_at,starts_at,ends_at)
        values ($1,'das-k','early',now()-interval '10 minutes',now()+interval '20 minutes',now()+interval '30 minutes',now()+interval '1 hour')`,
      [real]);
      mocks.from.mockImplementation((table: string) => {
        if (table === "event_pass_prizes") return {
          insert: async (prizes: Array<{ id: string; round_id: string; name: string }>) => {
            if (failPrizeInsert) return { error: "Testfehler" };
            for (const p of prizes) await db.query("insert into public.event_pass_prizes(id,round_id,name) values($1,$2,$3)", [p.id, p.round_id, p.name]);
            return {};
          },
        };
        if (table !== "event_pass_rounds") throw new Error(table);
        const conditions = (fn: (slug: string, id: string) => unknown) => ({
          eq: (key: string, slug: string) => {
            expect(key).toBe("event_slug");
            expect(slug).toMatch(/^das-k-test-/);
            return { eq: (idKey: string, id: string) => {
              expect(idKey).toBe("id");
              return fn(slug, id);
            } };
          },
        });
        return {
          insert: async (r: Record<string, string>) => {
            await db.query(`insert into public.event_pass_rounds(id,event_slug,bucket,opens_at,cutoff_at,starts_at,ends_at)
              values($1,$2,$3,$4,$5,$6,$7)`, [r.id, r.event_slug, r.bucket, r.opens_at, r.cutoff_at, r.starts_at, r.ends_at]);
            return {};
          },
          update: (r: Record<string, string>) => conditions((slug, id) => ({
            select: () => ({
              maybeSingle: async () => ({ data: (await db.query(
                "update public.event_pass_rounds set starts_at=$1, cutoff_at=$2 where event_slug=$3 and id=$4 returning id",
                [r.starts_at, r.cutoff_at, slug, id],
              )).rows[0] }),
            }),
          })),
          delete: () => conditions(async (slug, id) => db.query("delete from public.event_pass_rounds where event_slug=$1 and id=$2", [slug, id])),
        };
      });
      mocks.rpc.mockImplementation(async (name: string, args: { p_round: string; p_hash: string }) => {
        expect(name).toBe("event_pass_register");
        const row = (await db.query<{ data: string }>("select public.event_pass_register($1,$2) data", [args.p_round, args.p_hash])).rows[0];
        return row;
      });

      const result = await createDemoProbe();
      if (failPrizeInsert) {
        expect(result).toBe("unavailable");
        expect(mocks.redirect).not.toHaveBeenCalled();
        expect((await db.query("select id from public.event_pass_rounds where id<>$1", [real])).rows).toEqual([]);
        expect((await db.query("select id from public.event_pass_tickets")).rows).toEqual([]);
        return;
      }

      const { id } = (await db.query<{ id: string }>("select id from public.event_pass_rounds where id<>$1", [real])).rows[0];
      expect(mocks.redirect).toHaveBeenCalledWith({ href: `/team/messepass-test/${id}`, locale: "de" });
      const tickets = await db.query<{ browser_hash: string; round_id: string; number: number }>(
        "select browser_hash,round_id,number from public.event_pass_tickets order by number"
      );
      expect(tickets.rows).toHaveLength(4);
      expect(tickets.rows.every(t => t.round_id === id && demoGuestHashes(id).includes(t.browser_hash))).toBe(true);
      const prizes = await db.query<{ id: string; name: string }>("select id,name from public.event_pass_prizes where round_id=$1", [id]);
      expect(prizes.rows.map(r => r.name).sort()).toEqual(["Test-Booster", "Test-Geschenktüte"]);
      const [prize] = prizes.rows;
      const manage = async (rev: number, action: string, target: string) =>
        (await db.query<{ result: string }>("select public.event_pass_manage($1,$2,$3,$4) result", [id, rev, action, target])).rows[0].result;
      const activeDraw = async () => (await db.query<{ id: string; browser_hash: string; prize_id: string }>(
        "select d.id,t.browser_hash,d.prize_id from public.event_pass_draws d join public.event_pass_tickets t on d.ticket_id=t.id where d.round_id=$1 and d.status='called'", [id]
      )).rows[0];
      expect(await manage(0, "draw", prize.id)).toBe("ok");
      const first = await activeDraw();
      expect(await manage(1, "absent", first.id)).toBe("ok");
      const second = await activeDraw();
      expect(second.prize_id).toBe(prize.id);
      expect(second.browser_hash).not.toBe(first.browser_hash);
      expect(claimCode(second.browser_hash, second.id)).toMatch(/^[0-9A-F]{8}$/);
      expect(await manage(2, "claimed", second.id)).toBe("ok");
    } finally {
      await db.close();
    }
  });
});
