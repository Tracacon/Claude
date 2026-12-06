// Suchauftrag mit Benachrichtigung (Migration 20261206130000).
import { beforeAll, describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const ana = uid(101); // sucht Karten
const ben = uid(102); // stellt Karten ein
const cem = uid(103); // wird von Ana blockiert
const dan = uid(104); // zweite Suchende

type Note = { kind: string; listing_title: string | null; search_query: string | null; actor: { nickname: string } };
type Search = { id: string; query: string; match_count: number };

async function listing(owner: string, title: string, opts: { offer?: string; price?: number | null; status?: string; tcg?: string } = {}) {
  const offer = opts.offer ?? "sell";
  const price = opts.price !== undefined ? opts.price : offer === "trade" || offer === "gift" ? null : 1000;
  // Sammlungsstücke legt die App über create_listing mit dieser Einstellung an
  await t.db.query("select set_config('tracacon.collection', $1, false)", [opts.status === "collection" ? "on" : "off"]);
  const r = await t.db.query<{ id: string }>(
    `insert into public.listings (owner_id, title, tcg, kind, offer, price_cents, status)
     values ($1, $2, $3, 'sealed', $4, $5, 'active') returning id`,
    [owner, title, opts.tcg ?? "pokemon", offer, price],
  );
  return r.rows[0].id;
}
const save = async (user: string, query: string, extra: { tcg?: string; offer?: string; max?: number } = {}) =>
  (
    await t.as<{ v: string }>(user, "select public.create_saved_search($1, $2, null, $3, $4) as v", [
      query,
      extra.tcg ?? null,
      extra.offer ?? null,
      extra.max ?? null,
    ])
  ).rows[0].v;
const searches = async (user: string) =>
  (await t.as<{ v: Search[] }>(user, "select public.my_saved_searches() as v")).rows[0].v;
const notes = async (user: string) =>
  (await t.as<{ v: Note[] }>(user, "select public.my_notifications() as v")).rows[0].v.filter((n) => n.kind === "search_match");

beforeAll(async () => {
  t = await createDb();
  await t.member(ana, "Ana");
  await t.member(ben, "Ben");
  await t.member(cem, "Cem");
  await t.member(dan, "Dan");
});

describe("Suchauftrag", () => {
  it("anlegen, ansehen, doppelt anlegen ergibt denselben Auftrag", async () => {
    await listing(ben, "Glurak Booster Box"); // schon da, bevor der Auftrag existiert
    const id = await save(ana, "Glurak");
    expect(await save(ana, " glurak ")).toBe(id);
    const list = await searches(ana);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ query: "Glurak", match_count: 1 });
  });

  it("ein neues passendes Inserat meldet sich – Inserate von vorher nicht", async () => {
    expect(await notes(ana)).toHaveLength(0);
    await listing(ben, "Glurak ex Tin");
    const n = await notes(ana);
    expect(n).toHaveLength(1);
    expect(n[0]).toMatchObject({ listing_title: "Glurak ex Tin", search_query: "Glurak", actor: { nickname: "Ben" } });
  });

  it("nicht passende, eigene und nicht aktive Inserate melden sich nicht", async () => {
    await listing(ben, "Pikachu Tin");
    await listing(ana, "Mein Glurak Display");
    await listing(ben, "Glurak in der Sammlung", { status: "collection", offer: "trade" });
    expect(await notes(ana)).toHaveLength(1);
  });

  it("Karte aus der Sammlung wird zum Tausch freigegeben → Meldung, aber nur einmal", async () => {
    const id = await listing(ben, "Glurak Promo", { status: "collection", offer: "trade" });
    await t.db.query("update public.listings set status = 'active' where id = $1", [id]);
    expect(await notes(ana)).toHaveLength(2);
    await t.db.query("update public.listings set status = 'reserved' where id = $1", [id]);
    await t.db.query("update public.listings set status = 'active', title = 'Glurak Promo (neu)' where id = $1", [id]);
    expect(await notes(ana)).toHaveLength(2);
  });

  it("passt erst nach dem Speichern der Kartendetails → Meldung", async () => {
    await save(ana, "Charizard");
    const id = await listing(ben, "Karte 4/102");
    expect(await notes(ana)).toHaveLength(2);
    await t.db.query("update public.listings set card_name_en = 'Charizard' where id = $1", [id]);
    const n = await notes(ana);
    expect(n).toHaveLength(3);
    expect(n[0]).toMatchObject({ listing_title: "Karte 4/102", search_query: "Charizard" });
  });

  it("Filter: Spiel, Angebot und Höchstpreis", async () => {
    await save(dan, "Luffy", { tcg: "one_piece", offer: "trade", max: 2000 });
    await listing(ben, "Luffy Leader", { tcg: "pokemon", offer: "sell_or_trade", price: 1500 }); // falsches Spiel
    await listing(ben, "Luffy Alt Art", { tcg: "one_piece", offer: "sell", price: 1500 }); // nur Verkauf
    await listing(ben, "Luffy teuer", { tcg: "one_piece", offer: "sell_or_trade", price: 5000 }); // zu teuer
    expect(await notes(dan)).toHaveLength(0);
    await listing(ben, "Luffy Promo", { tcg: "one_piece", offer: "sell_or_trade", price: 1500 });
    expect((await notes(dan)).map((n) => n.listing_title)).toEqual(["Luffy Promo"]);
  });

  it("blockierte Personen lösen keine Meldung aus", async () => {
    await t.as(ana, "select public.block_user($1)", [cem]);
    await listing(cem, "Glurak von Cem");
    expect((await notes(ana)).some((n) => n.listing_title === "Glurak von Cem")).toBe(false);
  });

  it("mehrere passende Aufträge: trotzdem nur eine Meldung je Inserat", async () => {
    await save(ana, "Glurak Charizard");
    const before = (await notes(ana)).length;
    await listing(ben, "Glurak Charizard Bundle");
    expect((await notes(ana)).length).toBe(before + 1);
  });

  it("löschen: nur eigene; Auftrag und seine Meldungen sind weg", async () => {
    const [first] = await searches(ana);
    await t.as(dan, "select public.delete_saved_search($1)", [first.id]);
    expect((await searches(ana)).some((s) => s.id === first.id)).toBe(true);
    await t.as(ana, "select public.delete_saved_search($1)", [first.id]);
    expect((await searches(ana)).some((s) => s.id === first.id)).toBe(false);
  });

  it("Grenzen: Suchbegriff mindestens 2 Zeichen, höchstens 10 Aufträge, nicht ohne Anmeldung", async () => {
    await expect(save(dan, "x")).rejects.toThrow(/search_query_invalid/);
    for (let i = 0; (await searches(dan)).length < 10; i++) await save(dan, `Karte ${i}`);
    await expect(save(dan, "Eine zu viel")).rejects.toThrow(/too_many_searches/);
    await expect(t.as(null, "select public.create_saved_search('Glurak')")).rejects.toThrow();
    await expect(t.as(ana, "select * from public.saved_searches")).rejects.toThrow(/permission denied/);
  });

  it("Empfänger für die Handy-Mitteilung nur für den Server", async () => {
    const id = await listing(ben, "Glurak V");
    await expect(t.as(ana, "select public.search_match_recipients($1)", [id])).rejects.toThrow(/permission denied/);
    const r = await t.db.query<{ v: string[] }>("select public.search_match_recipients($1) as v", [id]);
    expect(r.rows[0].v).toContain(ana);
  });
});
