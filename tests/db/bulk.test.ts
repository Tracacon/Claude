// Prüft „Bulk“ im Marktplatz (Migration 20261209090000_bulk.sql): Kiste mit vielen Karten, Set, ungefähre Anzahl, mit/ohne Holos.
import { beforeAll, describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const seller = uid(1);
const other = uid(2);
let id: string;

beforeAll(async () => {
  t = await createDb();
  await t.member(seller, "Sammlerin");
  await t.member(other, "Fremder");
  const r = await t.as<{ create_listing: string }>(seller, "select public.create_listing($1::jsonb)", [
    JSON.stringify({ title: "Bulk · Stürmische Funken · ca. 100 Karten", tcg: "pokemon", kind: "bulk", offer: "trade", handover_event: true, photos: [] }),
  ]);
  id = r.rows[0].create_listing;
});

const details = (user: string, p: Record<string, unknown>) => t.as(user, "select public.set_listing_details($1::uuid, $2::jsonb)", [id, JSON.stringify(p)]);

describe("Bulk", () => {
  it("speichert Set, ungefähre Anzahl und Holos", async () => {
    await details(seller, { card_set: "Stürmische Funken", bulk_count: 100, bulk_holo: true });
    const r = await t.db.query<Record<string, unknown>>("select kind::text as kind, card_set, bulk_count, bulk_holo from public.listings where id = $1", [id]);
    expect(r.rows[0]).toEqual({ kind: "bulk", card_set: "Stürmische Funken", bulk_count: 100, bulk_holo: true });
  });

  it("zeigt die Angaben auf der Inseratseite und findet das Inserat über den Set-Namen", async () => {
    const r = await t.as<{ get_listing: { listing: Record<string, unknown> } }>(null, "select public.get_listing($1::uuid)", [id]);
    expect(r.rows[0].get_listing.listing).toMatchObject({ kind: "bulk", bulk_count: 100, bulk_holo: true });
    const s = await t.as<{ id: string }>(null, "select id from public.search_listings(p_query => 'Funken', p_kind => 'bulk')");
    expect(s.rows.map((x) => x.id)).toContain(id);
  });

  it("prüft die Anzahl und lässt nur den Eigentümer ändern", async () => {
    await expect(details(seller, { bulk_count: 0 })).rejects.toThrow();
    await expect(details(seller, { bulk_count: 100001 })).rejects.toThrow();
    await expect(details(other, { bulk_count: 5 })).rejects.toThrow(/not_found/);
  });
});
