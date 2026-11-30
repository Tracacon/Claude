// Prüft den Kummerkasten: Mitglieder schicken ein, nur das Team sieht alles (mit Namen).
import { beforeAll, describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const ana = uid(91);
const ben = uid(92);
const tom = uid(93); // Team

type Row = {
  id: string;
  kind: string;
  body: string;
  page: string | null;
  device: string | null;
  status: string;
  note: string | null;
  author_nickname: string | null;
  handled_by_nickname: string | null;
  total_count: string | number;
};

beforeAll(async () => {
  t = await createDb();
  await t.member(ana, "ana");
  await t.member(ben, "ben");
  await t.member(tom, "tom");
  await t.db.query("update public.profiles set role = 'team' where id = $1", [tom]);
});

describe("Kummerkasten", () => {
  it("Mitglieder können etwas einschicken, Gäste nicht", async () => {
    const r = await t.as<{ submit_feedback: string }>(ana, "select public.submit_feedback('idea', '  Bitte eine Wunschliste  ', '/marktplatz', 'iPhone Safari')");
    expect(r.rows[0].submit_feedback).toMatch(/^[0-9a-f-]{36}$/);
    await t.as(ben, "select public.submit_feedback('bug', 'Foto lädt nicht')");
    await expect(t.as(null, "select public.submit_feedback('idea', 'Hallo Welt')")).rejects.toThrow();
  });

  it("zu kurze oder zu lange Texte werden abgelehnt", async () => {
    await expect(t.as(ana, "select public.submit_feedback('other', ' a ')")).rejects.toThrow(/feedback_body_length/);
    await expect(t.as(ana, "select public.submit_feedback('other', $1)", ["x".repeat(2001)])).rejects.toThrow(/feedback_body_length/);
  });

  it("niemand liest die Tabelle direkt", async () => {
    await expect(t.as(ana, "select * from public.feedback")).rejects.toThrow();
    await expect(t.as(tom, "select * from public.feedback")).rejects.toThrow();
  });

  it("jeder sieht nur die eigenen Einsendungen", async () => {
    const r = await t.as<{ body: string; status: string }>(ana, "select * from public.my_feedback()");
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ body: "Bitte eine Wunschliste", status: "new" });
  });

  it("Liste, Zähler und Stand ändern nur fürs Team", async () => {
    await expect(t.as(ana, "select * from public.list_feedback()")).rejects.toThrow(/forbidden/);
    await expect(t.as(ana, "select public.set_feedback_status($1, 'done')", [uid(1)])).rejects.toThrow(/forbidden/);
    const c = await t.as<{ new_feedback_count: string }>(ana, "select public.new_feedback_count()");
    expect(Number(c.rows[0].new_feedback_count)).toBe(0);
  });

  it("das Team sieht alles mit Namen und kann den Stand ändern", async () => {
    const count = await t.as<{ new_feedback_count: string }>(tom, "select public.new_feedback_count()");
    expect(Number(count.rows[0].new_feedback_count)).toBe(2);

    const open = await t.as<Row>(tom, "select * from public.list_feedback()");
    expect(open.rows).toHaveLength(2);
    const idea = open.rows.find((r) => r.kind === "idea")!;
    expect(idea).toMatchObject({ author_nickname: "ana", page: "/marktplatz", device: "iPhone Safari" });
    expect(Number(idea.total_count)).toBe(2);

    await t.as(tom, "select public.set_feedback_status($1, 'done', 'kommt in Version 2')", [idea.id]);
    const after = await t.as<Row>(tom, "select * from public.list_feedback()");
    expect(after.rows.map((r) => r.kind)).toEqual(["bug"]);
    const done = await t.as<Row>(tom, "select * from public.list_feedback(true)");
    expect(done.rows[0]).toMatchObject({ status: "done", note: "kommt in Version 2", handled_by_nickname: "tom" });

    // Die Verfasserin sieht den neuen Stand, aber nicht die interne Notiz
    const mine = await t.as<Record<string, unknown>>(ana, "select * from public.my_feedback()");
    expect(mine.rows[0].status).toBe("done");
    expect(mine.rows[0]).not.toHaveProperty("note");

    await expect(t.as(tom, "select public.set_feedback_status($1, 'seen')", [uid(1)])).rejects.toThrow(/not_found/);
  });

  it("bremst bei mehr als 10 Einsendungen pro Stunde", async () => {
    for (let i = 0; i < 9; i++) await t.as(ben, "select public.submit_feedback('idea', $1)", [`Idee Nummer ${i}`]);
    await expect(t.as(ben, "select public.submit_feedback('idea', 'eine zu viel')")).rejects.toThrow(/rate_limited/);
  });
});
