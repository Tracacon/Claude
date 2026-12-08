// Rückmeldungen zur eigenen Kartenerkennung (Migration 20261208090000): nur Team, Trefferquote.
import { beforeAll, describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const team = uid(301);
const member = uid(302);

const save = (user: string | null, shown: string[], chosen: string | null) =>
  t.as(user, "select public.save_scan_feedback($1, $2, $3, $4)", ["pokemon", shown, chosen, JSON.stringify([{ emb: 0.8, fine: 0.6 }])]);
const stats = async (user: string) => (await t.as<{ v: Record<string, number> }>(user, "select public.scan_feedback_stats() as v")).rows[0].v;

beforeAll(async () => {
  t = await createDb();
  await t.member(team, "Tess");
  await t.member(member, "Mira");
  await t.db.query("update public.profiles set role = 'team' where id = $1", [team]);
});

describe("Rückmeldungen zur Bilderkennung", () => {
  it("Team speichert Rückmeldungen, die Trefferquote zählt Platz 1, gezeigt und nicht dabei", async () => {
    await save(team, ["pk:de:a", "pk:de:b"], "pk:de:a");
    await save(team, ["pk:de:a", "pk:de:b"], "pk:de:b");
    await save(team, ["pk:de:a"], null);
    expect(await stats(team)).toEqual({ total: 3, first: 1, shown: 2, missing: 1 });
  });

  it("normale Mitglieder und Gäste dürfen weder speichern noch auswerten", async () => {
    await expect(save(member, ["pk:de:a"], "pk:de:a")).rejects.toThrow(/not_allowed/);
    await expect(save(null, ["pk:de:a"], "pk:de:a")).rejects.toThrow();
    await expect(stats(member)).rejects.toThrow(/not_allowed/);
    await expect(t.as(member, "select * from public.scan_feedback")).rejects.toThrow();
  });

  it("lehnt zu viele Kandidaten ab", async () => {
    await expect(save(team, Array.from({ length: 21 }, (_, i) => `pk:de:${i}`), null)).rejects.toThrow(/invalid_input/);
  });
});
