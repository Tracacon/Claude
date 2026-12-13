import { beforeAll, describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

describe("Neue Mitglieder in App und Webseite", () => {
  let t: Awaited<ReturnType<typeof createDb>>;
  const opted = uid(201);
  const optedOut = uid(202);
  const privateMember = uid(203);
  const old = uid(204);
  const hidden = uid(205);
  const readWebsite = () => t.as<{ nickname: string }>(null, "select * from public.website_new_members()");

  beforeAll(async () => {
    t = await createDb();
    await t.member(opted, "Opted");
    await t.member(optedOut, "Default");
    await t.member(privateMember, "Private");
    await t.member(old, "Old");
    await t.member(hidden, "Hidden");
    await t.as(privateMember, "select public.update_privacy('followers', true)");
    await t.as(hidden, "select public.update_presence_settings(true, false)");
    await t.db.query("update public.profiles set created_at = now() - interval '15 days' where id = $1", [old]);
  });

  it("veröffentlicht standardmäßig niemanden auf der Webseite und lässt nur den eigenen Schalter lesen", async () => {
    expect((await readWebsite()).rows).toEqual([]);
    expect((await t.as(opted, "select public.my_website_signup() as allowed")).rows).toEqual([{ allowed: false }]);
    await expect(t.as(null, "select public.set_website_signup(true)")).rejects.toThrow();
    await expect(t.as(null, "select public.my_website_signup()")).rejects.toThrow();
    await expect(t.as(opted, "select * from public.website_signup_consents")).rejects.toThrow();
  });

  it("zeigt nur freigegebene öffentliche Profile der letzten 14 Tage und nur den Nickname", async () => {
    for (const id of [opted, privateMember, old, hidden]) {
      await t.as(id, "select public.set_website_signup(true)");
    }
    expect((await readWebsite()).rows).toEqual([{ nickname: "Opted" }]);
    expect((await t.as(opted, "select public.my_website_signup() as allowed")).rows).toEqual([{ allowed: true }]);
    expect((await t.as(optedOut, "select public.my_website_signup() as allowed")).rows).toEqual([{ allowed: false }]);

    await t.as(opted, "select public.set_website_signup(false)");
    expect((await readWebsite()).rows).toEqual([]);
  });

  it("hält private und versteckte Profile sowie die genaue Beitrittszeit auch aus dem App-Balken heraus", async () => {
    const { rows } = await t.as<{ nickname: string; created_at: string | null }>(
      null, "select nickname, created_at from public.new_members() order by nickname",
    );
    expect(rows).toEqual([{ nickname: "Default", created_at: null }, { nickname: "Opted", created_at: null }]);
  });
});
