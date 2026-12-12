// QR-Etiketten und Verkaufsliste (Migration 20261215120000_haendler_etiketten.sql)
import { beforeAll, describe, expect, it } from "vitest";
import { approveBookedDealers, createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const EVENT = uid(6101);
const shop = uid(6111);
const other = uid(6112);
const visitor = uid(6113);
const tom = uid(6114);
let box: string;
let boosters: string;
let foreign: string;

type Item = { id: string; title: string; quantity: number; code: string | null };
type Sale = { id: string; title: string; outcome: string; quantity: number; price_cents: number | null; list_price_cents: number | null; event: string | null };

async function create(user: string, p: Record<string, unknown>) {
  const r = await t.as<{ create_listing: string }>(user, "select public.create_listing($1::jsonb)", [
    JSON.stringify({ tcg: "pokemon", kind: "sealed", offer: "sell", status: "active", handover_event: true, ...p }),
  ]);
  return r.rows[0].create_listing;
}
const listing = async (id: string) =>
  (await t.db.query<{ status: string; quantity: number }>("select status::text, quantity from public.listings where id = $1", [id])).rows[0];
const items = async (user: string) => (await t.as<{ v: Item[] | null }>(user, "select public.my_label_items() as v")).rows[0].v;
const labels = async (user: string, ids: string[]) =>
  (await t.as<{ v: { id: string; code: string }[] }>(user, "select public.make_labels($1::uuid[]) as v", [ids])).rows[0].v;
const lookup = async (user: string | null, code: string) =>
  (await t.as<{ v: Record<string, unknown> | null }>(user, "select public.label_lookup($1) as v", [code])).rows[0].v;
const sell = async (user: string, code: string, outcome: string, price: number | null, qty = 1) =>
  (await t.as<{ v: { sale_id: string; left: number } }>(user, "select public.label_sell($1, $2, $3, $4) as v", [code, outcome, price, qty])).rows[0].v;
const sales = async (user: string) => (await t.as<{ v: Sale[] }>(user, "select public.my_sales() as v")).rows[0].v;
const undo = async (user: string, id: string) => (await t.as<{ v: string }>(user, "select public.sale_undo($1) as v", [id])).rows[0].v;

beforeAll(async () => {
  t = await createDb();
  await t.member(shop, "Hooked");
  await t.member(other, "Zweiter");
  await t.member(visitor, "Vera");
  await t.member(tom, "Tom");
  await t.db.query("update public.profiles set role = 'team' where id = $1", [tom]);
  await t.db.query("update auth.users set email_confirmed_at = now() where id = any($1::uuid[])", [[shop, other]]);
  await t.db.query(
    `insert into public.events (id, odoo_id, name, starts_at, ends_at, published)
     values ($1, 99601, 'New Year Cardshow', now() - interval '1 hour', now() + interval '7 hours', true)`,
    [EVENT],
  );
  await t.db.exec("set role service_role");
  try {
    await t.db.query("select public.sync_dealer_bookings($1)", [JSON.stringify([
      { odoo_id: 99601, bookings: [{ email: "hooked@example.com", name: "Hooked Cards" }, { email: "zweiter@example.com", name: "Zweiter Shop" }] },
    ])]);
  } finally {
    await t.db.exec("reset role");
  }
  await approveBookedDealers(t.db);
  box = await create(shop, { title: "Display Karmesin", price_cents: 15000 });
  boosters = await create(shop, { title: "Booster Purpur", price_cents: 500, quantity: 3 });
  foreign = await create(other, { title: "Fremde Box", price_cents: 9900 });
});

describe("Etiketten", () => {
  it("nur Händler und Team sehen die Etiketten-Liste und dürfen Etiketten anlegen", async () => {
    expect(await items(visitor)).toBeNull();
    expect((await items(tom))!).toEqual([]);
    expect((await items(shop))!.map((i) => i.title).sort()).toEqual(["Booster Purpur", "Display Karmesin"]);
    await expect(labels(visitor, [box])).rejects.toThrow(/not_dealer/);
    await expect(t.as(null, "select public.make_labels($1::uuid[])", [[box]])).rejects.toThrow();
  });

  it("legt Codes nur für eigene Inserate an und behält sie beim zweiten Mal", async () => {
    const first = await labels(shop, [box, boosters, foreign]);
    expect(first.map((x) => x.id).sort()).toEqual([box, boosters].sort());
    expect(first.every((x) => /^[a-z0-9]{12}$/.test(x.code))).toBe(true);
    const again = await labels(shop, [box]);
    expect(again[0].code).toBe(first.find((x) => x.id === box)!.code);
    expect((await items(shop))!.find((i) => i.id === box)!.code).toBe(again[0].code);
  });

  it("Tabellen sind nicht direkt lesbar", async () => {
    await expect(t.as(shop, "select * from public.listing_labels")).rejects.toThrow(/permission denied/);
    await expect(t.as(shop, "select * from public.dealer_sales")).rejects.toThrow(/permission denied/);
  });

  it("Scan: Eigentümer sieht alles, andere nur die Nummer des öffentlichen Inserats", async () => {
    const code = (await labels(shop, [box]))[0].code;
    expect(await lookup(shop, code)).toMatchObject({ mine: true, listing_id: box, title: "Display Karmesin", price_cents: 15000, quantity: 1, status: "active" });
    expect(await lookup(visitor, code)).toEqual({ mine: false, listing_id: box });
    expect(await lookup(null, code.toUpperCase())).toEqual({ mine: false, listing_id: box });
    expect(await lookup(shop, "gibtesnicht12")).toBeNull();
  });
});

describe("Abbuchen", () => {
  it("fremde Etiketten lassen sich nicht abbuchen", async () => {
    const code = (await labels(shop, [box]))[0].code;
    await expect(sell(other, code, "sold", 100)).rejects.toThrow(/not_found/);
    await expect(sell(visitor, code, "sold", 100)).rejects.toThrow(/not_found/);
    await expect(t.as(null, "select public.label_sell($1, 'sold', 1, 1)", [code])).rejects.toThrow();
    expect((await listing(box)).status).toBe("active");
  });

  it("prüft Art, Betrag und Anzahl", async () => {
    const code = (await labels(shop, [boosters]))[0].code;
    await expect(sell(shop, code, "gifted", 100)).rejects.toThrow(/invalid_action/);
    await expect(sell(shop, code, "sold", -1)).rejects.toThrow(/invalid_action/);
    await expect(sell(shop, code, "sold", 100, 4)).rejects.toThrow(/invalid_quantity/);
    await expect(sell(shop, code, "sold", 100, 0)).rejects.toThrow(/invalid_quantity/);
  });

  it("mehrere Stück: Anzahl zählt herunter, das letzte Stück erledigt das Inserat", async () => {
    const code = (await labels(shop, [boosters]))[0].code;
    expect((await sell(shop, code, "sold", 900, 2)).left).toBe(1);
    expect(await listing(boosters)).toEqual({ status: "active", quantity: 1 });
    expect((await sell(shop, code, "traded", null)).left).toBe(0);
    expect((await listing(boosters)).status).toBe("done");
    await expect(sell(shop, code, "sold", 500)).rejects.toThrow(/already_sold/);
    expect(await lookup(visitor, code)).toEqual({ mine: false, listing_id: null });
  });

  it("Verkaufsliste: nur die eigene, mit Messe, Betrag und Listenpreis", async () => {
    const mine = await sales(shop);
    expect(mine.map((s) => [s.title, s.outcome, s.quantity, s.price_cents, s.list_price_cents, s.event])).toEqual([
      ["Booster Purpur", "traded", 1, null, 500, "New Year Cardshow"],
      ["Booster Purpur", "sold", 2, 900, 500, "New Year Cardshow"],
    ]);
    expect(await sales(other)).toEqual([]);
  });

  it("Betrag nachtragen geht nur in der eigenen Liste", async () => {
    const traded = (await sales(shop))[0];
    await expect(t.as(other, "select public.sale_set_price($1, 100)", [traded.id])).rejects.toThrow(/not_found/);
    await t.as(shop, "select public.sale_set_price($1, 450)", [traded.id]);
    expect((await sales(shop))[0].price_cents).toBe(450);
    await t.as(shop, "select public.sale_set_price($1, null)", [traded.id]);
    expect((await sales(shop))[0].price_cents).toBeNull();
  });

  it("Rückgängig stellt Status und Anzahl wieder her", async () => {
    const [last, first] = await sales(shop);
    await expect(undo(other, last.id)).rejects.toThrow(/not_found/);
    expect(await undo(shop, last.id)).toBe("restored");
    expect(await listing(boosters)).toEqual({ status: "active", quantity: 1 });
    expect(await undo(shop, first.id)).toBe("restored");
    expect(await listing(boosters)).toEqual({ status: "active", quantity: 3 });
    expect(await sales(shop)).toEqual([]);
  });

  it("Rückgängig nach gelöschtem Inserat entfernt nur den Eintrag", async () => {
    const code = (await labels(shop, [box]))[0].code;
    const { sale_id } = await sell(shop, code, "sold", 14000);
    expect((await listing(box)).status).toBe("done");
    await t.as(shop, "select public.remove_listing($1, 'sold')", [box]);
    expect((await sales(shop))[0]).toMatchObject({ title: "Display Karmesin", price_cents: 14000 });
    expect(await undo(shop, sale_id)).toBe("removed");
    expect(await lookup(shop, code)).toBeNull();
  });
});
