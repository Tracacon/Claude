// Rollenwahl nach der Anmeldung (Migration 20261219090000_rollenwahl.sql)
import { beforeAll, describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const ana = uid(6101);
const tom = uid(6102);
const gast = uid(6103);

const q = async <T,>(user: string | null, sql: string, args: unknown[] = []) => (await t.as<T>(user, sql, args)).rows[0];
const save = async (user: string, role: string) => (await q<{ r: string }>(user, "select public.role_request_save($1) as r", [role])).r;
const badges = async (user: string) => (await q<{ b: string[] }>(gast, "select public.profile_badges($1) as b", [user])).b;

beforeAll(async () => {
  t = await createDb();
  await t.member(ana, "Ana");
  await t.member(tom, "Tom");
  await t.member(gast, "Gast");
  await t.db.query("update public.profiles set role = 'team' where id = $1", [tom]);
});

describe("Rollenwahl", () => {
  it("Besucher gilt sofort, Sponsor wartet auf das Team", async () => {
    expect(await save(ana, "visitor")).toBe("ok");
    expect((await q<{ r: { status: string } }>(ana, "select public.my_role_request() as r")).r.status).toBe("approved");
    expect(await save(ana, "sponsor")).toBe("ok");
    expect((await q<{ r: { role: string; status: string } }>(ana, "select public.my_role_request() as r")).r).toEqual({ role: "sponsor", status: "pending" });
    expect(await save(ana, "chef")).toBe("invalid");
    expect(await badges(ana)).not.toContain("sponsor");
  });

  it("Nur das Team sieht und entscheidet Wünsche", async () => {
    await expect(q(ana, "select public.team_role_requests()")).rejects.toThrow();
    await expect(q(ana, "select public.team_role_decide($1, true)", [ana])).rejects.toThrow();
    const list = (await q<{ r: { nickname: string; role: string }[] }>(tom, "select public.team_role_requests() as r")).r;
    expect(list).toEqual([expect.objectContaining({ nickname: "Ana", role: "sponsor" })]);
    expect((await q<{ r: string }>(tom, "select public.team_role_decide($1, true) as r", [ana])).r).toBe("ok");
    expect(await badges(ana)).toContain("sponsor");
    expect((await q<{ r: string }>(tom, "select public.team_role_decide($1, true) as r", [ana])).r).toBe("invalid");
  });

  it("Entschiedene Rolle lässt sich nicht selbst auf eine andere Rolle umstellen", async () => {
    expect(await save(ana, "creator")).toBe("decided");
    expect(await save(ana, "sponsor")).toBe("ok");
  });

  it("Team vergibt und entzieht Abzeichen frei, Fremde nicht", async () => {
    await expect(q(ana, "select public.team_badge_set('Gast', 'creator', true)")).rejects.toThrow();
    expect((await q<{ r: string }>(tom, "select public.team_badge_set('gast', 'creator', true) as r")).r).toBe("ok");
    expect(await badges(gast)).toContain("creator");
    expect((await q<{ r: string }>(tom, "select public.team_badge_set('Nobody', 'creator', true) as r")).r).toBe("unknown");
    expect((await q<{ r: string }>(tom, "select public.team_badge_set('Gast', 'team', true) as r")).r).toBe("invalid");
    expect((await q<{ r: string }>(tom, "select public.team_badge_set('Gast', 'creator', false) as r")).r).toBe("ok");
    expect(await badges(gast)).not.toContain("creator");
  });

  it("Ablehnen vergibt kein Abzeichen", async () => {
    expect(await save(gast, "creator")).toBe("ok");
    await q(tom, "select public.team_role_decide($1, false)", [gast]);
    expect(await badges(gast)).not.toContain("creator");
  });
});
