// Prüft das offizielle Konto „tracacon.de“ (Migration 20261209100000_offizielles_konto.sql).
import { beforeAll, describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const konto = uid(7);
const member = uid(8);
const photo = (n: number) => `30000000-0000-0000-0000-${n.toString(16).padStart(12, "0")}`;

/** SQL wie der GitHub-Ablauf mit dem geheimen Schlüssel */
async function asService<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  await t.db.exec("set role service_role");
  try {
    return await t.db.query<T>(sql, params);
  } finally {
    await t.db.exec("reset role");
  }
}

beforeAll(async () => {
  t = await createDb();
  await t.member(member, "Sammlerin");
  await t.signUp(konto, "app@tracacon.de");
});

describe("Offizielles Konto", () => {
  it("wird angelegt, nur einmal", async () => {
    expect((await asService<{ official_account: string | null }>("select public.official_account()")).rows[0].official_account).toBeNull();
    await asService("select public.setup_official_account($1::uuid, $2, $3)", [konto, "Offizielles Konto", "https://www.tracacon.de"]);
    const p = await t.db.query<Record<string, unknown>>("select nickname, bio, website from public.profiles where id = $1", [konto]);
    expect(p.rows[0]).toEqual({ nickname: "tracacon.de", bio: "Offizielles Konto", website: "https://www.tracacon.de" });
    expect((await asService<{ official_account: string }>("select public.official_account()")).rows[0].official_account).toBe(konto);
    await expect(asService("select public.setup_official_account($1::uuid, '', '')", [member])).rejects.toThrow(/already_exists/);
  });

  it("veröffentlicht Beiträge, denselben Text nur einmal, nur mit vorhandenen Fotos", async () => {
    await expect(asService("select public.publish_official_post('Hallo', array[$1::uuid])", [photo(1)])).rejects.toThrow(/photo_missing/);
    await t.db.query("insert into storage.objects (bucket_id, name) values ('post-photos', $1)", [`${konto}/${photo(1)}.jpg`]);
    const a = await asService<{ publish_official_post: { id: string; created: boolean } }>("select public.publish_official_post('Hallo', array[$1::uuid])", [photo(1)]);
    expect(a.rows[0].publish_official_post.created).toBe(true);
    const b = await asService<{ publish_official_post: { id: string; created: boolean } }>("select public.publish_official_post('Hallo', array[$1::uuid])", [photo(1)]);
    expect(b.rows[0].publish_official_post).toEqual({ id: a.rows[0].publish_official_post.id, created: false });
    const post = await t.db.query<{ author_id: string }>("select author_id from public.posts where id = $1", [a.rows[0].publish_official_post.id]);
    expect(post.rows[0].author_id).toBe(konto);
  });

  it("Mitglieder dürfen die Funktionen nicht benutzen", async () => {
    await expect(t.as(member, "select public.publish_official_post('X', array[$1::uuid])", [photo(1)])).rejects.toThrow(/permission denied/);
    await expect(t.as(member, "select public.official_account()")).rejects.toThrow(/permission denied/);
  });
});
