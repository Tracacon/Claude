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

describe("Testfotos zur Rückmeldung", () => {
  it("speichert Fotopfade aus dem eigenen Ordner, richtige Karte und Notiz", async () => {
    await t.as(team, "select public.save_scan_feedback($1, $2, $3, $4, $5, $6, $7, $8)", [
      "pokemon", ["pk:de:a"], null, "[]", `${team}/abcd1234_karte.jpg`, `${team}/abcd1234_rand.jpg`, "tcgdex:sv03.5-199", "Glurak",
    ]);
    const row = (await t.db.query<{ photo: string; truth: string; note: string }>("select photo, truth, note from public.scan_feedback order by id desc limit 1")).rows[0];
    expect(row).toEqual({ photo: `${team}/abcd1234_karte.jpg`, truth: "tcgdex:sv03.5-199", note: "Glurak" });
  });

  it("lehnt Fotos aus fremden Ordnern ab", async () => {
    await expect(
      t.as(team, "select public.save_scan_feedback($1, $2, $3, $4, $5)", ["pokemon", ["pk:de:a"], null, "[]", `${member}/abcd1234_karte.jpg`]),
    ).rejects.toThrow(/invalid_input/);
  });

  it("nur das Team darf Testfotos hochladen", async () => {
    await t.as(team, "insert into storage.objects (bucket_id, name) values ('scan-tests', $1)", [`${team}/abcd1234_karte.jpg`]);
    // Ganzes Foto aus der Kamera-App (zur Prüfung des Ausschneidens), andere Namen nicht
    await t.as(team, "insert into storage.objects (bucket_id, name) values ('scan-tests', $1)", [`${team}/abcd1234_ganz.jpg`]);
    await expect(t.as(team, "insert into storage.objects (bucket_id, name) values ('scan-tests', $1)", [`${team}/abcd1234_foto.jpg`])).rejects.toThrow();
    await expect(t.as(member, "insert into storage.objects (bucket_id, name) values ('scan-tests', $1)", [`${member}/abcd1234_karte.jpg`])).rejects.toThrow();
    await expect(t.as(team, "insert into storage.objects (bucket_id, name) values ('scan-tests', $1)", [`${member}/abcd1234_karte.jpg`])).rejects.toThrow();
  });
});
