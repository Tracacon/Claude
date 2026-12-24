import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const team = uid(1161), guest = uid(1163), event = uid(1165), hidden = uid(1166);
type R = Record<string, unknown> | null;
const get = async (who: string | null, id = event) => (await t.as<{ r: R }>(who, "select public.entry_times_get($1) as r", [id])).rows[0].r;
const save = async (who: string | null, early: string | null, regular: string | null, late: string | null, ends: string | null, id = event) =>
  (await t.as<{ r: R }>(who, "select public.entry_times_save($1,$2,$3,$4,$5) as r", [id, early, regular, late, ends])).rows[0].r;

beforeAll(async () => {
  t = await createDb();
  for (const [id, n] of [[team, "ZeitTeam"], [guest, "ZeitGast"]]) await t.member(id, n);
  await t.db.query("update public.profiles set role='team' where id=$1", [team]);
  await t.db.query(`insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values
    ($1,1165,'Zeitprobe',now(),now()+interval '7 hours',true),($2,1166,'Versteckt',now(),now()+interval '7 hours',false)`, [event, hidden]);
});

it("Team speichert Zeiten, Gäste sehen sie, Early und Late Access sind freiwillig", async () => {
  expect(await get(null)).toBeNull();
  const times = { early: "10:00", regular: "11:00", late: "14:00", ends: "17:00" };
  expect(await save(team, "10:00", "11:00", "14:00", "17:00")).toEqual({ times });
  expect(await get(null)).toEqual(times);
  expect(await save(team, null, "11:30", null, "17:00")).toEqual({ times: { early: null, regular: "11:30", late: null, ends: "17:00" } });
});

it("weist falsche Reihenfolge, Gäste und nicht veröffentlichte Events ab", async () => {
  for (const [a, b, c, d] of [["11:00", "11:00", null, "17:00"], [null, "11:00", "10:00", "17:00"], [null, "11:00", "14:00", "14:00"], [null, null, null, "17:00"], [null, "11:00", null, null]] as const) {
    expect(await save(team, a, b, c, d)).toEqual({ error: "order" });
  }
  expect(await get(guest)).toMatchObject({ regular: "11:30" });
  await expect(save(guest, null, "11:00", null, "17:00")).rejects.toThrow(/forbidden/);
  await expect(save(null, null, "11:00", null, "17:00")).rejects.toThrow();
  await expect(t.as(guest, "select * from public.entry_times")).rejects.toThrow(/permission denied/);
  expect(await save(team, null, "11:00", null, "17:00", hidden)).toEqual({ error: "inactive" });
  expect(await get(null, hidden)).toBeNull();
});

it("die SQL-Datei darf zweimal laufen und behält die Zeiten", async () => {
  await t.db.exec(readFileSync(new URL("../../supabase/migrations/20261224160000_einlasszeiten.sql", import.meta.url), "utf8"));
  expect(await get(null)).toMatchObject({ regular: "11:30" });
});
