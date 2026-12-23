import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const owner = uid(1790), follower = uid(1791), stranger = uid(1792);
beforeAll(async () => {
  t = await createDb();
  for (const [id, name] of [[owner, "BinderAnna"], [follower, "BinderBen"], [stranger, "BinderCem"]]) await t.member(id, name);
  await t.as(follower, "select public.follow_user($1)", [owner]);
});
async function binder(name: string, vis: string) {
  return (await t.as<{ id: string }>(owner, "select public.save_binder(null,$1,'red',$2) as id", [name, vis])).rows[0].id;
}
async function post(b: string, aud = "public") {
  return (await t.as<{ id: string }>(owner, "select public.create_binder_post($1,'Mein Binder',$2) as id", [b, aud])).rows[0].id;
}
async function get(viewer: string | null, id: string) {
  return (await t.as<{ item: unknown }>(viewer, "select public.get_post($1) as item", [id])).rows[0].item;
}
async function preview(viewer: string | null, id: string) {
  return (await t.as(viewer, "select * from public.post_binder_previews($1::uuid[])", [[id]])).rows;
}
describe("Binder-Beiträge", () => {
  it("öffentlicher Binder ohne Foto wird dynamisch gezeigt; Likes, Kommentare und Raster", async () => {
    const b = await binder("Roter Binder", "public");
    const id = await post(b);
    expect(await get(null, id)).toMatchObject({ binder: { id: b, name: "Roter Binder", color: "red", cover_image: null }, photos: [] });
    expect(await preview(null, id)).toMatchObject([{ post_id: id, binder: { id: b } }]);
    expect((await t.as(null, "select id,photo_count from public.profile_posts('BinderAnna')")).rows).toContainEqual({ id, photo_count: 0 });
    expect((await t.as(null, "select id from public.explore_posts(60)")).rows).toContainEqual({id});
    await t.as(follower, "select public.toggle_like($1)", [id]);
    await t.as(follower, "select public.add_comment($1,'Schöner Binder')", [id]);
    expect(await get(follower, id)).toMatchObject({ liked: true, like_count: 1, comment_count: 1 });
    await t.as(owner, "select public.save_binder($1,'Blauer Binder','blue','public')", [b]);
    expect(await get(null, id)).toMatchObject({ binder: { name: "Blauer Binder", color: "blue" } });
    await t.as(owner, "delete from public.binders where id=$1", [b]);
    expect(await get(owner, id)).toBeNull();
    expect(await preview(null, id)).toEqual([]);
  });
  it("verschärfte Sichtbarkeit gilt sofort auch für alle Feed-/Rasterwege", async () => {
    const b = await binder("Erst öffentlich", "public");
    const id = await post(b);
    await t.as(owner, "select public.save_binder($1,'Nur Follower','red','followers')", [b]);
    expect(await get(null, id)).toBeNull();
    expect(await get(stranger, id)).toBeNull();
    expect(await get(follower, id)).toMatchObject({ binder: { name: "Nur Follower" } });
    expect(await preview(stranger, id)).toEqual([]);
    expect((await t.as(stranger, "select id from public.profile_posts('BinderAnna')")).rows).not.toContainEqual({id});
    expect(JSON.stringify((await t.as(stranger, "select public.feed()")).rows)).not.toContain(id);
    await t.as(owner, "select public.save_binder($1,'Nun privat','red','private')", [b]);
    expect(await get(follower, id)).toBeNull();
    expect(await preview(follower, id)).toEqual([]);
    expect((await t.as<{p:{post_count:number}}>(follower,"select public.get_profile('BinderAnna') as p")).rows[0].p.post_count).toBe(0);
    expect(await get(owner, id)).toMatchObject({binder:{name:"Nun privat"}});
    await expect(t.as(follower, "select public.toggle_like($1)", [id])).rejects.toThrow();
  });
  it("Follower-Binder bleibt Follower-Beitrag, private/fremde Binder nicht teilbar", async () => {
    const b = await binder("Nur Follower", "followers");
    const id = await post(b);
    expect(await get(owner, id)).toMatchObject({ audience: "followers" });
    expect(await get(null, id)).toBeNull();
    await t.as(owner, "select public.save_binder($1,'Nun öffentlich','red','public')", [b]);
    expect(await get(null, id)).toBeNull();
    const privateId = await binder("Geheim", "private");
    await expect(post(privateId)).rejects.toThrow(/binder_private/);
    await expect(t.as(stranger, "select public.create_binder_post($1,'x','public')", [b])).rejects.toThrow(/not_found/);
    await expect(t.as(null, "select public.create_binder_post($1,'x','public')", [b])).rejects.toThrow(/permission denied/);
    await expect(t.as(stranger, "select public.binder_post_preview($1)", [id])).rejects.toThrow(/permission denied/);
    await expect(t.as(owner, "select public.create_post('ohne', '{}'::uuid[])")).rejects.toThrow(/photo_required/);
  });
  it("Migration wiederholbar; vorhandene Posts bleiben erhalten", async () => {
    const b = await binder("Bleibt", "public");
    const id = await post(b);
    await t.db.exec(readFileSync("supabase/migrations/20261223160000_binder_beitraege.sql", "utf8"));
    expect(await get(null,id)).toMatchObject({binder:{name:"Bleibt"}});
  });
});
