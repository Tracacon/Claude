// Herzen für ganze Binder (Migration 20261210090000).
import { beforeAll, describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const ana = uid(81); // Besitzerin der Binder
const ben = uid(82); // gibt Herzen
let offen = "";
let privat = "";

const toggle = async (user: string, id: string) =>
  (await t.as<{ v: { liked: boolean; count: number } }>(user, "select public.toggle_binder_like($1) as v", [id])).rows[0].v;
const state = async (user: string | null, ids: string[]) =>
  (await t.as<{ binder_id: string; like_count: string; liked: boolean }>(user, "select * from public.binder_like_state($1::uuid[])", [ids])).rows.map(
    (r) => ({ id: r.binder_id, count: Number(r.like_count), liked: r.liked }),
  );
const notes = async (user: string) =>
  (await t.as<{ v: { kind: string; binder_id: string | null; binder_name: string | null; binder_owner_nickname: string | null }[] }>(
    user, "select public.my_notifications() as v")).rows[0].v;

beforeAll(async () => {
  t = await createDb();
  await t.member(ana, "Ana");
  await t.member(ben, "Ben");
  offen = (await t.as<{ v: string }>(ana, "select public.save_binder(null, 'Glurak-Binder', 'red', 'public') as v")).rows[0].v;
  privat = (await t.as<{ v: string }>(ana, "select public.save_binder(null, 'Privat', 'red', 'private') as v")).rows[0].v;
});

describe("Binder liken", () => {
  it("Herz geben und wieder wegnehmen, Anzahl für alle sichtbar", async () => {
    expect(await toggle(ben, offen)).toEqual({ liked: true, count: 1 });
    expect(await state(ben, [offen])).toEqual([{ id: offen, count: 1, liked: true }]);
    expect(await state(null, [offen])).toEqual([{ id: offen, count: 1, liked: false }]);
    expect(await toggle(ben, offen)).toEqual({ liked: false, count: 0 });
  });

  it("Besitzerin bekommt eine Benachrichtigung mit Bindername, auch nach Wiederklicken nur eine", async () => {
    await toggle(ben, offen);
    await toggle(ben, offen);
    await toggle(ben, offen);
    const n = (await notes(ana)).filter((x) => x.kind === "binder_like");
    expect(n).toHaveLength(1);
    expect(n[0]).toMatchObject({ binder_id: offen, binder_name: "Glurak-Binder", binder_owner_nickname: "Ana" });
  });

  it("eigene und private Binder nicht; Gäste gar nicht", async () => {
    await expect(toggle(ana, offen)).rejects.toThrow(/invalid_action/);
    await expect(toggle(ben, privat)).rejects.toThrow(/not_found/);
    expect(await state(ben, [privat])).toEqual([]);
    await expect(t.as(null, "select public.toggle_binder_like($1)", [offen])).rejects.toThrow(/permission denied/);
  });

  it("Binder löschen entfernt Herzen und Benachrichtigungen", async () => {
    await t.db.query("delete from public.binders where id = $1", [offen]);
    expect((await notes(ana)).filter((x) => x.kind === "binder_like")).toHaveLength(0);
    expect((await t.db.query("select * from public.binder_likes")).rows).toHaveLength(0);
  });

  it("Tabelle ist nicht direkt lesbar", async () => {
    await expect(t.as(ben, "select * from public.binder_likes")).rejects.toThrow(/permission denied/);
  });
});
