// Prüfabfrage supabase/pruefen/fehlende-teile.sql: auf einer vollständigen Datenbank fehlt nichts.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createDb } from "./helpers";

describe("Prüfabfrage fehlende Teile", () => {
  it("meldet nichts, wenn alle SQL-Dateien ausgeführt sind; meldet eine fehlende Tabelle", async () => {
    const t = await createDb();
    const sql = readFileSync(new URL("../../supabase/pruefen/fehlende-teile.sql", import.meta.url), "utf8");
    expect((await t.db.query(sql)).rows).toEqual([]);
    await t.db.exec("drop table public.binder_likes");
    const rows = (await t.db.query<{ datei: string; was: string }>(sql)).rows;
    expect(rows).toEqual([expect.objectContaining({ datei: "20261210090000", was: "binder_likes" })]);
  });
});
