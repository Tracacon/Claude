// Herzen für Karten im Binder (Migration 20261207140000).
import { beforeAll, describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const ana = uid(71); // Besitzerin der Karten
const ben = uid(72); // gibt Herzen
const cem = uid(73); // wird später blockiert
let glurak = "";
let geheim = "";

async function card(owner: string, title: string, binder: string | null = null) {
  const r = await t.db.query<{ id: string }>(
    "insert into public.listings (owner_id, title, tcg, kind, offer, status, binder_id) values ($1, $2, 'pokemon', 'single', 'trade', 'collection', $3) returning id",
    [owner, title, binder],
  );
  // Beim Anlegen wird ein Inserat erst einmal aktiv: danach in die Sammlung legen
  await t.db.query("update public.listings set status = 'collection' where id = $1", [r.rows[0].id]);
  return r.rows[0].id;
}
const toggle = async (user: string, id: string) =>
  (await t.as<{ v: { liked: boolean; count: number } }>(user, "select public.toggle_listing_like($1) as v", [id])).rows[0].v;
const state = async (user: string | null, ids: string[]) =>
  (await t.as<{ listing_id: string; like_count: string; liked: boolean }>(user, "select * from public.listing_like_state($1::uuid[])", [ids])).rows.map(
    (r) => ({ id: r.listing_id, count: Number(r.like_count), liked: r.liked }),
  );
const notes = async (user: string) =>
  (await t.as<{ v: { kind: string; listing_title: string | null }[] }>(user, "select public.my_notifications() as v")).rows[0].v;

beforeAll(async () => {
  t = await createDb();
  await t.member(ana, "Ana");
  await t.member(ben, "Ben");
  await t.member(cem, "Cem");
  const privat = (await t.as<{ v: string }>(ana, "select public.save_binder(null, 'Privat', 'red', 'private') as v")).rows[0].v;
  glurak = await card(ana, "Glurak");
  geheim = await card(ana, "Geheimkarte", privat);
});

describe("Karten liken", () => {
  it("Herz geben und wieder wegnehmen", async () => {
    expect(await toggle(ben, glurak)).toEqual({ liked: true, count: 1 });
    expect(await state(ben, [glurak])).toEqual([{ id: glurak, count: 1, liked: true }]);
    expect(await toggle(ben, glurak)).toEqual({ liked: false, count: 0 });
  });

  it("die Besitzerin bekommt eine Benachrichtigung, auch nach Wiederklicken nur eine", async () => {
    await toggle(ben, glurak);
    await toggle(ben, glurak);
    await toggle(ben, glurak);
    const likes = (await notes(ana)).filter((n) => n.kind === "card_like");
    expect(likes).toHaveLength(1);
    expect(likes[0].listing_title).toBe("Glurak");
  });

  it("Besucher ohne Anmeldung sehen die Anzahl, können aber kein Herz geben", async () => {
    expect(await state(null, [glurak])).toEqual([{ id: glurak, count: 1, liked: false }]);
    await expect(t.as(null, "select public.toggle_listing_like($1)", [glurak])).rejects.toThrow();
  });

  it("nicht die eigene Karte und nicht in fremden privaten Bindern", async () => {
    await expect(toggle(ana, glurak)).rejects.toThrow(/invalid_action/);
    await expect(toggle(ben, geheim)).rejects.toThrow(/not_found/);
    expect(await state(ben, [geheim])).toEqual([]);
    expect(await state(ana, [geheim])).toEqual([{ id: geheim, count: 0, liked: false }]);
  });

  it("Blockierte können kein Herz geben und zählen nicht mit", async () => {
    await toggle(cem, glurak);
    expect((await state(ben, [glurak]))[0].count).toBe(2);
    await t.as(ana, "select public.block_user($1)", [cem]);
    expect((await state(ben, [glurak]))[0].count).toBe(1);
    await expect(toggle(cem, glurak)).rejects.toThrow();
  });
});
