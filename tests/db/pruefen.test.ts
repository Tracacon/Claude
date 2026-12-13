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

it("erkennt fehlende Kassenfunktionen auch bei gleichnamiger Funktion mit anderen Argumenten", async () => {
  const { db } = await createDb();
  const sql = readFileSync(new URL("../../supabase/pruefen/fehlende-teile.sql", import.meta.url), "utf8");
  try {
    await db.exec(`
      alter function public.pos_entry_blocks(uuid,boolean) rename to probe_blocks;
      create function public.pos_entry_blocks() returns int language sql as 'select 1';
      alter function public.pos_direct_ticket(uuid,boolean,text,boolean) rename to probe_direct;
      alter function public.entry_capacity_stop(uuid,boolean,integer,boolean) rename to probe_hold;
      alter table public.entry_numbers rename column paid_block to probe_paid;
    `);
    const rows = (await db.query<{datei:string;was:string}>(sql)).rows;
    expect(rows.map(r => r.datei)).toEqual(["20261218110000","20261218120000","20261219100000"]);
    for (const name of ["entry_numbers.paid_block","pos_entry_blocks","pos_direct_ticket","entry_capacity_stop"]) {
      expect(rows.map(r=>r.was).join(" ")).toContain(name);
    }
  } finally { await db.close(); }
});
