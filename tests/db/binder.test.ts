// Sammelkartenbinder (Migration 20261127230000_binder.sql).
import { beforeAll, describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const ana = uid(91);
const ben = uid(92); // folgt Ana
const cem = uid(93); // folgt niemandem
let n = 1;
const photo = () => `50000000-0000-0000-0000-${(n++).toString(16).padStart(12, "0")}`;

async function card(user: string, title: string) {
  const r = await t.as<{ create_listing: string }>(user, "select public.create_listing($1::jsonb)", [
    JSON.stringify({ title, tcg: "pokemon", kind: "single", offer: "trade", handover_event: true, status: "collection", photos: [photo(), photo()] }),
  ]);
  return r.rows[0].create_listing;
}
async function binder(user: string, name: string, visibility = "public") {
  const r = await t.as<{ save_binder: string }>(user, "select public.save_binder(null, $1, 'red', $2)", [name, visibility]);
  return r.rows[0].save_binder;
}
const put = (user: string, l: string, b: string | null, pocket: number | null = null) =>
  t.as<{ set_listing_binder: number | null }>(user, "select public.set_listing_binder($1, $2, $3)", [l, b, pocket]);
async function pockets(viewer: string | null, b: string) {
  const r = await t.as<{ title: string; pocket: number }>(viewer, "select title, pocket from public.profile_collection('Ana') where binder_id = $1 order by pocket", [b]);
  return r.rows.map((x) => [x.title, x.pocket]);
}
async function binders(viewer: string | null) {
  const r = await t.as<{ name: string; card_count: string }>(viewer, "select name, card_count from public.profile_binders('Ana')");
  return r.rows.map((x) => [x.name, Number(x.card_count)]);
}

beforeAll(async () => {
  t = await createDb();
  await t.member(ana, "Ana");
  await t.member(ben, "Ben");
  await t.member(cem, "Cem");
  await t.as(ben, "select public.follow_user($1)", [ana]);
});

describe("Binder", () => {
  let main: string;
  let a: string, b: string, c: string;

  it("legt Karten in das erste freie Fach", async () => {
    main = await binder(ana, "Pokémon 151");
    a = await card(ana, "Bisasam");
    b = await card(ana, "Glumanda");
    c = await card(ana, "Schiggy");
    expect((await put(ana, a, main)).rows[0].set_listing_binder).toBe(0);
    expect((await put(ana, b, main, 4)).rows[0].set_listing_binder).toBe(4);
    expect((await put(ana, c, main)).rows[0].set_listing_binder).toBe(1);
    expect(await pockets(null, main)).toEqual([["Bisasam", 0], ["Schiggy", 1], ["Glumanda", 4]]);
  });

  it("tauscht beim Umsortieren zwei Karten", async () => {
    await t.as(ana, "select public.move_listing_pocket($1, 4)", [a]);
    expect(await pockets(null, main)).toEqual([["Schiggy", 1], ["Bisasam", 4], ["Glumanda", 0]].sort((x, y) => (x[1] as number) - (y[1] as number)));
    await t.as(ana, "select public.move_listing_pocket($1, 20)", [c]); // leeres Fach auf Seite 3
    expect((await pockets(null, main)).find((x) => x[0] === "Schiggy")).toEqual(["Schiggy", 20]);
  });

  it("verbietet fremde Binder und belegte Fächer", async () => {
    const foreign = await binder(ben, "Bens Binder");
    await expect(put(ana, a, foreign)).rejects.toThrow(/not_found/);
    await expect(put(ben, a, foreign)).rejects.toThrow(/not_found/);
    await expect(put(ana, c, main, 4)).rejects.toThrow(/pocket_taken/);
    await expect(t.as(ben, "select public.move_listing_pocket($1, 7)", [a])).rejects.toThrow(/not_found/);
    await expect(t.as(ana, "update public.listings set binder_id = null where id = $1", [a])).rejects.toThrow(/permission denied/);
  });

  it("zeigt Binder je nach Sichtbarkeit", async () => {
    const fol = await binder(ana, "Für Follower", "followers");
    const priv = await binder(ana, "Geheim", "private");
    const d = await card(ana, "Mew");
    await put(ana, d, priv);
    expect(await binders(cem)).toEqual([["Pokémon 151", 3]]);
    expect(await binders(ben)).toEqual([["Pokémon 151", 3], ["Für Follower", 0]]);
    expect((await binders(ana)).map((x) => x[0])).toEqual(["Pokémon 151", "Für Follower", "Geheim"]);
    // Karte im privaten Binder ist für andere auch direkt nicht sichtbar
    const direct = await t.as<{ get_listing: unknown }>(ben, "select public.get_listing($1)", [d]);
    expect(direct.rows[0].get_listing).toBeNull();
    void fol;
  });

  it("legt eine Karte aus einem anderen Binder in ein bestimmtes leeres Fach", async () => {
    const other = await binder(ana, "Zweiter Binder");
    const e = await card(ana, "Pikachu");
    await put(ana, e, other);
    expect((await put(ana, e, main, 7)).rows[0].set_listing_binder).toBe(7);
    expect((await pockets(null, main)).find((x) => x[0] === "Pikachu")).toEqual(["Pikachu", 7]);
    expect(await pockets(null, other)).toEqual([]);
  });

  it("speichert einen Effekt für den Einband", async () => {
    const r = await t.as<{ save_binder: string }>(ana, "select public.save_binder(null, 'Glitzer', 'purple', 'public', 'holo')");
    const id = r.rows[0].save_binder;
    const b = await t.as<{ effect: string }>(null, "select effect from public.profile_binders('Ana') where id = $1", [id]);
    expect(b.rows[0].effect).toBe("holo");
    await expect(t.as(ana, "select public.save_binder($1, 'Glitzer', 'purple', 'public', 'disco')", [id])).rejects.toThrow();
    await t.as(ana, "delete from public.binders where id = $1", [id]);
  });

  it("setzt Titelbilder und behält sie in der Bildersammlung", async () => {
    const r = await t.as<{ save_binder: string }>(ana, "select public.save_binder(null, 'Mit Bild', 'black', 'public')");
    const id = r.rows[0].save_binder;
    const img1 = "60000000-0000-0000-0000-000000000001";
    const img2 = "60000000-0000-0000-0000-000000000002";
    await t.as(ana, "select public.set_binder_cover($1, $2)", [id, img1]);
    await t.as(ana, "select public.set_binder_cover($1, $2)", [id, img2]);
    const b = await t.as<{ cover_image: string }>(null, "select cover_image from public.profile_binders('Ana') where id = $1", [id]);
    expect(b.rows[0].cover_image).toBe(img2);
    const lib = await t.as<{ image_id: string; kind: string }>(ana, "select image_id, kind from public.my_image_library() where kind = 'cover'");
    expect(lib.rows.map((x) => x.image_id)).toEqual([img2, img1]);
    // Kartenvorderseiten erscheinen ebenfalls
    const cards = await t.as<{ kind: string }>(ana, "select kind from public.my_image_library() where kind = 'card'");
    expect(cards.rows.length).toBeGreaterThan(0);
    // Fremde sehen nichts
    expect((await t.as(ben, "select * from public.my_image_library() where kind = 'cover'")).rows).toEqual([]);
    // Entfernen: img1 wird nicht mehr genutzt, img2 schon
    expect((await t.as<{ r: boolean }>(ana, "select public.remove_library_image($1) as r", [img1])).rows[0].r).toBe(true);
    expect((await t.as<{ r: boolean }>(ana, "select public.remove_library_image($1) as r", [img2])).rows[0].r).toBe(false);
    await expect(t.as(ben, "select public.set_binder_cover($1, null)", [id])).rejects.toThrow(/not_found/);
    await t.as(ana, "delete from public.binders where id = $1", [id]);
  });

  it("merkt ein neues Foto schon vor dem ersten Binder und nutzt es in mehreren eigenen Bindern", async () => {
    const img = "60000000-0000-0000-0000-000000000003";
    const remember = "insert into public.image_library (image_id) values ($1) on conflict (owner_id, image_id) do nothing";
    await t.as(cem, remember, [img]);
    await t.as(cem, remember, [img]);
    expect((await t.as(cem, "select image_id from public.my_image_library() where kind='cover'")).rows).toEqual([{image_id:img}]);
    expect((await t.as(ana, "select image_id from public.my_image_library() where image_id=$1", [img])).rows).toEqual([]);
    await expect(t.as(ana, "insert into public.image_library (owner_id,image_id) values ($1,$2)", [cem,img])).rejects.toThrow();
    const a = await binder(cem,"Erstes Cover");
    const b = await binder(cem,"Zweites Cover");
    await t.as(cem,"select public.set_binder_cover($1,$2)",[a,img]);
    await t.as(cem,"select public.set_binder_cover($1,$2)",[b,img]);
    await t.as(cem,"delete from public.binders where id=$1",[a]);
    expect((await t.as(cem,"select cover_image from public.my_binders() where id=$1",[b])).rows).toEqual([{cover_image:img}]);
    expect((await t.as(cem,"select image_id from public.my_image_library() where kind='cover'")).rows).toEqual([{image_id:img}]);
  });

  it("ändert und löscht Binder; Karten landen dann in „Ohne Binder“", async () => {
    await t.as(ana, "select public.save_binder($1, 'Kanto', 'blue', 'public')", [main]);
    await expect(t.as(ben, "select public.save_binder($1, 'Gekapert', 'blue', 'public')", [main])).rejects.toThrow(/not_found/);
    await expect(binder(ana, "   ")).rejects.toThrow();
    await t.as(ana, "delete from public.binders where id = $1", [main]);
    const r = await t.db.query<{ binder_id: string | null; pocket: number | null }>("select binder_id, pocket from public.listings where id = $1", [a]);
    expect(r.rows[0]).toEqual({ binder_id: null, pocket: null });
  });
  it("löscht Binder mit entfernten, erledigten und aktiven Karten", async () => {
    const id = await binder(ana, "Alles dabei", "public");
    const other = await binder(ana, "Anderer", "public");
    const open = await card(ana, "Öffentliches Inserat");
    const removed = await card(ana, "Entfernte Karte");
    const done = await card(ana, "Erledigte Karte");
    for (const l of [open, removed, done]) await put(ana, l, id);
    await t.db.query("update public.listings set status = 'active', offer = 'trade' where id = $1", [open]);
    await t.db.query("select set_config('tracacon.moderation', 'on', false)");
    await t.db.query("update public.listings set status = 'removed', removed_reason = 'test' where id = $1", [removed]);
    await t.db.query("update public.listings set status = 'done' where id = $1", [done]);
    await t.db.query("select set_config('tracacon.moderation', 'off', false)");
    const sees = async (viewer: string, l: string) =>
      (await t.as<{ g: unknown }>(viewer, "select public.get_listing($1) as g", [l])).rows[0].g !== null;

    // Entfernte Karte darf nicht in einen anderen Binder wandern und nicht wieder aktiv werden
    await expect(put(ana, removed, other)).rejects.toThrow(/listing_removed/);
    await expect(t.as(ana, "update public.listings set status = 'active' where id = $1", [removed])).rejects.toThrow();

    await t.as(ana, "delete from public.binders where id = $1", [id]);
    const r = await t.db.query<{ id: string; binder_id: string | null; pocket: number | null; status: string }>(
      "select id, binder_id, pocket, status from public.listings where id = any($1)", [[open, removed, done]]);
    expect(r.rows).toHaveLength(3);
    expect(r.rows.every((x) => x.binder_id === null && x.pocket === null)).toBe(true);
    const status = Object.fromEntries(r.rows.map((x) => [x.id, x.status]));
    expect(status[open]).toBe("active");
    expect(status[removed]).toBe("removed");
    expect(status[done]).toBe("done");
    expect(await sees(ben, open)).toBe(true); // bewusst öffentlich bleibt öffentlich
    expect(await sees(ben, removed)).toBe(false); // moderierte Karte bleibt weg
  });

  it("löscht einen privaten Binder samt seinen Karten, aber keine fremden", async () => {
    const id = await binder(ana, "Weg damit", "private");
    const c1 = await card(ana, "Sammlungsstück");
    const c2 = await card(ana, "Reserviertes Stück");
    const done = await card(ana, "Verkauftes Stück");
    const elsewhere = await card(ana, "Lose Karte");
    for (const l of [c1, c2, done]) await put(ana, l, id);
    await t.db.query("update public.listings set status = 'reserved', offer = 'trade' where id = $1", [c2]);
    await t.db.query("update public.listings set status = 'done' where id = $1", [done]);
    const wipe = "delete from public.listings where binder_id = $1 and status in ('collection', 'active', 'reserved') returning tcg, kind";
    expect((await t.as(ben, wipe, [id])).rows).toHaveLength(0);
    expect((await t.as(ana, wipe, [id])).rows).toHaveLength(2);
    await t.as(ana, "insert into public.collection_removals (reason, tcg, kind) values ('other', 'pokemon', 'single')");
    await t.as(ana, "delete from public.binders where id = $1", [id]);
    const left = await t.db.query<{ id: string }>("select id from public.listings where id = any($1)", [[c1, c2, done, elsewhere]]);
    expect(left.rows.map((x) => x.id).sort()).toEqual([done, elsewhere].sort());
    const photos = await t.db.query("select 1 from public.listing_photos where listing_id = any($1)", [[c1, c2]]);
    expect(photos.rows).toHaveLength(0);
  });

  it("schützt Sammlungskarten aus nicht öffentlichen Bindern (privat, nur Follower)", async () => {
    const priv = await binder(ana, "Geheim", "private");
    const priv2 = await binder(ana, "Geheim 2", "private");
    const fol = await binder(ana, "Follower", "followers");
    const pub = await binder(ana, "Offen", "public");
    const c1 = await card(ana, "Geheime Karte");
    const offer = await card(ana, "Angebot im Geheimbinder");
    await put(ana, c1, priv);
    await put(ana, offer, priv);
    await t.db.query("update public.listings set status = 'active', offer = 'trade' where id = $1", [offer]);
    const sees = async (viewer: string, l: string) =>
      (await t.as<{ g: unknown }>(viewer, "select public.get_listing($1) as g", [l])).rows[0].g !== null;
    expect(await sees(ben, c1)).toBe(false);
    expect(await sees(cem, c1)).toBe(false);

    // Löschen, Herauslösen und Verschieben in einen offeneren Binder sind gesperrt
    await expect(t.as(ana, "delete from public.binders where id = $1", [priv])).rejects.toThrow(/private_card_exposed/);
    await expect(put(ana, c1, null)).rejects.toThrow(/private_card_exposed/);
    await expect(put(ana, c1, fol)).rejects.toThrow(/private_card_exposed/);
    await expect(put(ana, c1, pub)).rejects.toThrow(/private_card_exposed/);
    expect(await sees(ben, c1)).toBe(false);
    expect(await sees(cem, c1)).toBe(false);

    // Umhängen in einen gleich geschützten Binder geht, und der Binder lässt sich danach löschen
    await put(ana, c1, priv2);
    expect(await sees(ben, c1)).toBe(false);
    // ausdrücklich öffentliches Angebot blockiert nicht
    await put(ana, offer, null);
    await t.as(ana, "delete from public.binders where id = $1", [priv]);
    expect(await sees(ben, offer)).toBe(true);

    // Follower-Binder: in privaten Binder darf (stärker geschützt), nach „Ohne Binder“ nicht
    const c2 = await card(ana, "Follower-Karte");
    await put(ana, c2, fol);
    expect(await sees(ben, c2)).toBe(true); // echter Follower (follow_user in beforeAll) sieht die Karte im Follower-Binder
    expect(await sees(cem, c2)).toBe(false); // Nicht-Follower nicht
    await expect(put(ana, c2, null)).rejects.toThrow(/private_card_exposed/);
    await expect(put(ana, c2, pub)).rejects.toThrow(/private_card_exposed/);
    await put(ana, c2, priv2);
    expect(await sees(ben, c2)).toBe(false); // nach dem Wechsel in den privaten Binder auch der Follower nicht mehr
    expect(await sees(cem, c2)).toBe(false);
    await expect(put(ana, c2, null)).rejects.toThrow(/private_card_exposed/);
    expect(await sees(ben, c2)).toBe(false);

    // Karte selbst löschen und leere Binder löschen geht weiter
    await t.as(ana, "select public.remove_listing($1, 'other')", [c1]);
    await t.as(ana, "select public.remove_listing($1, 'other')", [c2]);
    await t.as(ana, "delete from public.binders where id = $1", [priv2]);
    await t.as(ana, "delete from public.binders where id = $1", [fol]);
    await t.as(ana, "delete from public.binders where id = $1", [pub]);
  });

  it("Konto löschen klappt auch mit privaten Sammlungskarten", async () => {
    const dan = uid(94);
    await t.member(dan, "Dan");
    const b = await t.as<{ save_binder: string }>(dan, "select public.save_binder(null, 'Geheim', 'red', 'private')");
    const l = await card(dan, "Karte");
    await put(dan, l, b.rows[0].save_binder);
    await t.db.query("delete from auth.users where id = $1", [dan]);
    expect((await t.db.query("select 1 from public.listings where id = $1", [l])).rows).toHaveLength(0);
  });
});
