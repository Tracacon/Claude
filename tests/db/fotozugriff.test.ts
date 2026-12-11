import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

describe("Zugriff auf App-Bilder", () => {
  it("prüft die Sichtbarkeit gespeicherter Fotos und schaltet die öffentlichen Adressen beim Wechsel ab", async () => {
    const t = await createDb();
    const owner = uid(410);
    const viewer = uid(411);
    const post = uid(412);
    const photo = uid(413);
    const cover = uid(414);
    const path = `${owner}/${photo}_t.jpg`;
    const coverPath = `${owner}/${cover}.jpg`;
    await t.member(uid(409), "Team");
    await t.member(owner, "Besitzerin");
    await t.member(viewer, "Besucherin");
    await t.db.query("insert into public.posts (id, author_id) values ($1, $2)", [post, owner]);
    await t.db.query("insert into public.post_photos (id, post_id, position) values ($1, $2, 0)", [photo, post]);
    await t.db.query("insert into storage.objects (bucket_id, name) values ('post-photos', $1), ('listing-photos', $2)", [path, coverPath]);
    const read = (user: string | null, bucket: string, file: string) =>
      t.as(user, "select name from storage.objects where bucket_id = $1 and name = $2", [bucket, file]);

    expect((await read(null, "post-photos", path)).rows).toHaveLength(1);
    await t.db.query("update public.profiles set profile_visibility = 'followers' where id = $1", [owner]);
    expect((await read(viewer, "post-photos", path)).rows).toHaveLength(0);
    expect((await read(owner, "post-photos", path)).rows).toHaveLength(1);

    const binder = await t.as<{ id: string }>(owner, "select public.save_binder(null, 'Mappe', 'red', 'private') as id");
    await t.db.query("update public.binders set cover_image = $1 where id = $2", [cover, binder.rows[0].id]);
    expect((await read(viewer, "listing-photos", coverPath)).rows).toHaveLength(0);
    expect((await read(owner, "listing-photos", coverPath)).rows).toHaveLength(1);
    await t.db.exec(readFileSync(new URL("../../supabase/rollout/fotos-privat-aktivieren.sql", import.meta.url), "utf8"));
    const buckets = await t.db.query<{ public: boolean }>("select public from storage.buckets where id in ('listing-photos', 'post-photos')");
    expect(buckets.rows).toEqual([{ public: false }, { public: false }]);
  });

  it("erhält das Vorschaubild erledigter Inserate nur für berechtigte Chat-Beteiligte", async () => {
    const t = await createDb();
    const seller = uid(440);
    const buyer = uid(441);
    const stranger = uid(442);
    const photo = uid(443);
    const thumb = `${seller}/${photo}_t.jpg`;
    await t.member(uid(439), "Team");
    await t.member(seller, "Anbieterin");
    await t.member(buyer, "Kaufinteressent");
    await t.member(stranger, "Besucherin");
    const listing = await t.as<{ id: string }>(seller, "select public.create_listing($1::jsonb) as id", [
      JSON.stringify({ title: "Test-Inserat", tcg: "lorcana", kind: "single", offer: "trade", handover_event: true, photos: [photo] }),
    ]);
    await t.db.query("insert into storage.objects (bucket_id, name) values ('listing-photos', $1)", [thumb]);
    await t.as(buyer, "select public.start_conversation($1)", [listing.rows[0].id]);
    await t.db.query("update public.listings set status = 'done' where id = $1", [listing.rows[0].id]);
    const read = async (viewer: string | null) =>
      (await t.as(viewer, "select name from storage.objects where bucket_id = 'listing-photos' and name = $1", [thumb])).rows;
    expect(await read(buyer)).toEqual([{ name: thumb }]);
    expect(await read(stranger)).toHaveLength(0);
    expect(await read(null)).toHaveLength(0);
    await t.db.query("insert into public.blocks (blocker_id, blocked_id) values ($1, $2)", [seller, buyer]);
    expect(await read(buyer)).toHaveLength(0);
  });

});
