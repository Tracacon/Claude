// Fehlende Kartenbilder: weitere Bildquellen erlauben und bei gespeicherten Karten nachtragen
// (Migration 20261231190000_kartenbilder_nachtragen.sql).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import extra from "../../src/lib/card-images-extra.json";
import { extraCardImage } from "../../src/lib/card-image-fallback";
import { createDb, uid } from "./helpers";

const FILE = "20261231190000_kartenbilder_nachtragen.sql";
const sql = readFileSync(join(__dirname, "../../supabase/migrations", FILE), "utf8");
const ana = uid(311);
let t: Awaited<ReturnType<typeof createDb>>;
const base = { card_name: "Karte", card_set: "Set", card_number: "1/100", card_language: "de", variant: "normal", condition: "near_mint", quantity: 1 };
const add = async (ref: string, image: string | null) =>
  (await t.as<{ ids: string[] }>(ana, "select public.add_scanned_cards(null, $1::jsonb) as ids", [JSON.stringify([{ ...base, card_ref: ref, card_image: image }])])).rows[0].ids[0];
const row = async (id: string) => (await t.db.query<{ card_image: string | null; updated_at: Date }>("select card_image, updated_at from public.listings where id = $1", [id])).rows[0];

beforeAll(async () => {
  t = await createDb([FILE]);
  await t.member(ana, "Ana");
});

describe("Kartenbilder nachtragen", () => {
  it("trägt fehlende Bilder nach und lässt alles andere stehen", async () => {
    const misty = await add("tcgdex:30th-c-005", null);
    const glurak = await add("tcgdex:base1-4", null);
    const kit = await add("tcgdex:tk-ex-latia-1", null);
    const own = await add("tcgdex:base1-2", "https://assets.tcgdex.net/de/base/base1/2/low.webp");
    const unknown = await add("tcgdex:hgssp-HGSS18", null);
    const before = await row(misty);
    await t.db.exec(sql);
    await t.db.exec(sql);
    expect((await row(misty)).card_image).toBe(extraCardImage("30th-c-005"));
    expect((await row(misty)).updated_at).toEqual(before.updated_at);
    expect((await row(glurak)).card_image).toBe("https://assets.tcgdex.net/en/base/base1/4/low.webp");
    expect((await row(kit)).card_image).toBe(extraCardImage("tk-ex-latia-1"));
    expect((await row(own)).card_image).toBe("https://assets.tcgdex.net/de/base/base1/2/low.webp");
    expect((await row(unknown)).card_image).toBeNull();
    const trig = await t.db.query("select tgenabled from pg_trigger where tgname = 'listings_set_updated_at'");
    expect(trig.rows).toEqual([{ tgenabled: "O" }]);
  });

  it("nimmt jede Adresse aus der Bilderliste an, fremde Adressen nicht", async () => {
    for (const urls of [Object.keys(extra).map((id) => extraCardImage(id))]) {
      const con = await t.db.query<{ def: string }>("select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'listings_card_image_check'");
      const check = con.rows[0].def.replace(/^CHECK/, "");
      const bad = await t.db.query(`select card_image from unnest($1::text[]) as card_image where not ${check}`, [urls]);
      expect(bad.rows).toEqual([]);
    }
    await expect(add("tcgdex:mep-001", "https://images.scrydex.com.invalid/pokemon/mep-1/small")).rejects.toThrow();
    await expect(add("tcgdex:mep-001", "https://limitlesstcg.nyc3.digitaloceanspaces.com/andere/MEP/MEP_001.png")).rejects.toThrow();
  });
});
