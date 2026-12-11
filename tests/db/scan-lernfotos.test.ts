// Lernen aus Nutzerfotos (Migration 20261211190000_scan_lernfotos.sql)
import { beforeAll, describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const ana = uid(501);
const ben = uid(502);
const photo = (user: string, name = "abcdef123456") => `${user}/${name}.jpg`;

const register = (user: string, path: string) =>
  t.as<{ v: string }>(user, "select public.register_scan_learning_photo($1, $2, false, 'sv1-1') as v", [path, ["sv1-1", "sv1-2"]]);
const asService = async <T>(sql: string, params: unknown[] = []) => {
  await t.db.exec("set role service_role");
  try {
    return (await t.db.query<T>(sql, params)).rows;
  } finally {
    await t.db.exec("reset role");
  }
};

beforeAll(async () => {
  t = await createDb();
  await t.member(ana, "Ana");
  await t.member(ben, "Ben");
});

describe("Lernfotos", () => {
  it("ohne Zustimmung: kein Hochladen, kein Anmelden", async () => {
    expect((await t.as<{ v: boolean | null }>(ana, "select public.my_scan_learning() as v")).rows[0].v).toBeNull();
    await expect(register(ana, photo(ana))).rejects.toThrow(/not_allowed/);
    await expect(
      t.as(ana, "insert into storage.objects (bucket_id, name, owner) values ('scan-lernfotos', $1, $2)", [photo(ana), ana]),
    ).rejects.toThrow(/row-level security/);
  });

  it("mit Zustimmung: nur in den eigenen Ordner, Bestätigung nur für eigene Fotos", async () => {
    await t.as(ana, "select public.set_scan_learning(true)");
    expect((await t.as<{ v: boolean }>(ana, "select public.my_scan_learning() as v")).rows[0].v).toBe(true);
    await t.as(ana, "insert into storage.objects (bucket_id, name, owner) values ('scan-lernfotos', $1, $2)", [photo(ana), ana]);
    await expect(
      t.as(ana, "insert into storage.objects (bucket_id, name, owner) values ('scan-lernfotos', $1, $2)", [photo(ben), ana]),
    ).rejects.toThrow(/row-level security/);
    await expect(register(ana, photo(ben))).rejects.toThrow(/invalid_input/);
    const id = (await register(ana, photo(ana))).rows[0].v;
    // Ben darf Anas Foto nicht bestätigen
    expect((await t.as<{ v: number }>(ben, "select public.confirm_scan_learning_photos($1) as v", [JSON.stringify([{ id, card: "sv1-9" }])])).rows[0].v).toBe(0);
    expect((await t.as<{ v: number }>(ana, "select public.confirm_scan_learning_photos($1) as v", [JSON.stringify([{ id, card: "sv1-1", lang: "de" }])])).rows[0].v).toBe(1);
    // nur einmal
    expect((await t.as<{ v: number }>(ana, "select public.confirm_scan_learning_photos($1) as v", [JSON.stringify([{ id, card: "sv1-2" }])])).rows[0].v).toBe(0);
    // Tabelle selbst ist für Mitglieder gesperrt
    await expect(t.as(ana, "select * from public.scan_learning_photos")).rejects.toThrow(/permission denied/);
  });

  it("nächtlicher Ablauf: nur service_role; gelernt, Widerruf und Löschen", async () => {
    await expect(t.as(ana, "select * from public.scan_learning_job()")).rejects.toThrow(/permission denied/);
    const rows = await asService<{ id: string; card_id: string; allowed: boolean; image_cards: string[] }>("select * from public.scan_learning_job()");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ card_id: "sv1-1", allowed: true, image_cards: ["sv1-1", "sv1-2"] });
    await asService("select public.scan_learning_done($1, null)", [JSON.stringify([{ id: rows[0].id, vector_id: `lern:${rows[0].id}` }])]);
    const [learned] = await asService<{ status: string; photo: string | null; vector_id: string }>("select status, photo, vector_id from public.scan_learning_job()");
    expect(learned).toMatchObject({ status: "gelernt", photo: null, vector_id: `lern:${rows[0].id}` });

    // Widerruf: alle Einträge werden zum Entfernen markiert, neue Fotos sind gesperrt
    await t.as(ana, "select public.set_scan_learning(false)");
    const [withdrawn] = await asService<{ status: string; allowed: boolean }>("select status, allowed from public.scan_learning_job()");
    expect(withdrawn).toEqual({ status: "entfernen", allowed: false });
    await expect(register(ana, photo(ana, "zzzzzz999999"))).rejects.toThrow(/not_allowed/);
    await asService("select public.scan_learning_done(null, $1)", [[rows[0].id]]);
    expect(await asService("select * from public.scan_learning_job()")).toEqual([]);
  });

  it("gelöschtes Konto: Eintrag bleibt ohne Mitglied, damit der Ablauf aufräumen kann", async () => {
    await t.as(ben, "select public.set_scan_learning(true)");
    await register(ben, photo(ben));
    await t.db.query("delete from public.profiles where id = $1", [ben]);
    const rows = await asService<{ user_id: string | null; allowed: boolean }>("select user_id, allowed from public.scan_learning_job()");
    expect(rows).toEqual([{ user_id: null, allowed: false }]);
  });
});
