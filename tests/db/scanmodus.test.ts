// Scan-Modus: viele gescannte Karten auf einmal speichern (Migration 20261206150000_scanmodus.sql).
import { beforeAll, describe, expect, it } from "vitest";
import { arrangeBinderCopies } from "../../src/lib/scan-binder-placement";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const ana = uid(211);
const ben = uid(212);

const zobiris = {
  card_ref: "tcgdex:me06-060",
  card_name: "Zobiris",
  card_name_en: "Sableye",
  card_set: "Delta-Herrschaft",
  card_number: "060/103",
  card_rarity: "Häufig",
  card_image: "https://assets.tcgdex.net/de/me/me06/060",
  card_language: "de",
  variant: "reverse_holo",
  condition: "near_mint",
  quantity: 2,
};

async function add(user: string, binder: string | null, cards: unknown[]) {
  const r = await t.as<{ ids: string[] }>(user, "select public.add_scanned_cards($1, $2::jsonb) as ids", [binder, JSON.stringify(cards)]);
  return r.rows[0].ids;
}
async function binder(user: string, name: string) {
  const r = await t.as<{ save_binder: string }>(user, "select public.save_binder(null, $1, 'red', 'public')", [name]);
  return r.rows[0].save_binder;
}

beforeAll(async () => {
  t = await createDb();
  await t.member(ana, "Ana");
  await t.member(ben, "Ben");
});

describe("Gescannte Karten speichern", () => {
  it("legt Karten ohne Fotos in die Sammlung, mit allen Kartendaten", async () => {
    const [id] = await add(ana, null, [zobiris]);
    const r = await t.db.query(
      `select status::text, tcg::text, kind::text, title, title_auto, condition::text, card_language, variant, quantity,
              card_ref, card_name, card_name_en, card_set, card_number, binder_id, owner_id
         from public.listings where id = $1`,
      [id],
    );
    expect(r.rows[0]).toEqual({
      status: "collection", tcg: "pokemon", kind: "single", title: "Zobiris 060/103", title_auto: true,
      condition: "near_mint", card_language: "de", variant: "reverse_holo", quantity: 2,
      card_ref: "tcgdex:me06-060", card_name: "Zobiris", card_name_en: "Sableye", card_set: "Delta-Herrschaft",
      card_number: "060/103", binder_id: null, owner_id: ana,
    });
  });

  it("speichert offizielle japanische Kartenbilder und weist fremde Bildquellen zurück", async () => {
    const japanese = {
      ...zobiris,
      card_ref: "pokemon-ja:36723",
      card_name: "リザードン",
      card_set: "名探偵ピカチュウ",
      card_number: "006/024",
      card_language: "ja",
      card_image: "https://www.pokemon-card.com/assets/images/card_images/large/SMP2/036723_P_RIZADON.jpg",
    };
    const [id] = await add(ana, null, [japanese]);
    const saved = await t.db.query("select card_ref, card_image from public.listings where id = $1", [id]);
    expect(saved.rows[0]).toEqual({ card_ref: japanese.card_ref, card_image: japanese.card_image });
    await expect(add(ana, null, [{ ...japanese, card_image: "https://www.pokemon-card.com.invalid/assets/images/card_images/large/SMP2/036723_P_RIZADON.jpg" }])).rejects.toThrow();
  });

  it("legt Karten in die gewünschten Fächer eines Binders, belegte Fächer werden übersprungen", async () => {
    const b = await binder(ana, "Delta");
    const ids = await add(ana, b, [
      { ...zobiris, pocket: 4 },
      { ...zobiris, card_name: "Lahmus", pocket: 4 },
      { ...zobiris, card_name: "Glurak" },
    ]);
    const r = await t.db.query<{ id: string; pocket: number }>("select id, pocket from public.listings where binder_id = $1", [b]);
    const pocket = Object.fromEntries(r.rows.map((x) => [x.id, x.pocket]));
    expect([pocket[ids[0]], pocket[ids[1]], pocket[ids[2]]]).toEqual([4, 0, 1]);
  });

  it("legt fünf Exemplare als Stapel oder einzeln ab, ohne belegte Fächer zu ändern", async () => {
    const b = await binder(ana, "Stapel und einzelne Fächer");
    const [existing] = await add(ana, b, [{ ...zobiris, quantity: 1, pocket: 1 }]);
    const copies = { ...zobiris, quantity: 5, pocket: null };
    const [stack] = await add(ana, b, arrangeBinderCopies([copies], false));
    const spread = await add(ana, b, arrangeBinderCopies([copies, { ...zobiris, quantity: 1, pocket: 3 }], true));
    const result = await t.db.query<{ id: string; quantity: number; pocket: number }>(
      "select id, quantity, pocket from public.listings where binder_id = $1", [b],
    );
    const byId = Object.fromEntries(result.rows.map((row) => [row.id, [row.pocket, row.quantity]]));
    expect(byId[existing]).toEqual([1, 1]);
    expect(byId[stack]).toEqual([0, 5]);
    expect(spread.map((id) => byId[id])).toEqual([[3, 1], [2, 1], [4, 1], [5, 1], [6, 1], [7, 1]]);
  });

  it("verlangt den Zustand und eine erkennbare Karte; alles oder nichts", async () => {
    const before = await t.db.query<{ n: number }>("select count(*)::int as n from public.listings where owner_id = $1", [ana]);
    await expect(add(ana, null, [zobiris, { ...zobiris, condition: "" }])).rejects.toThrow(/condition_required/);
    await expect(add(ana, null, [{ ...zobiris, card_name: "", card_number: "" }])).rejects.toThrow(/invalid_action/);
    await expect(add(ana, null, [{ ...zobiris, condition: "kaputt" }])).rejects.toThrow();
    const after = await t.db.query<{ n: number }>("select count(*)::int as n from public.listings where owner_id = $1", [ana]);
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });

  it("höchstens 100 Karten auf einmal, nur eigene Binder, nur angemeldet", async () => {
    await expect(add(ana, null, [])).rejects.toThrow(/invalid_action/);
    await expect(add(ana, null, Array.from({ length: 101 }, () => zobiris))).rejects.toThrow(/invalid_action/);
    const fremd = await binder(ben, "Bens Binder");
    await expect(add(ana, fremd, [zobiris])).rejects.toThrow(/not_found/);
    await expect(t.as(null, "select public.add_scanned_cards(null, $1::jsonb)", [JSON.stringify([zobiris])])).rejects.toThrow();
  });

  it("Tausch ohne Fotos geht mit erkannter Karte", async () => {
    const [id] = await add(ana, null, [zobiris]);
    await t.as(ana, "select public.quick_mark($1, 'trade')", [id]);
    const r = await t.db.query<{ status: string }>("select status::text from public.listings where id = $1", [id]);
    expect(r.rows[0].status).toBe("active");
  });
});

describe("Kartenbild in Sammlung und Binder (Migration 20261207120000)", () => {
  it("profile_collection liefert das Bild aus der Kartendatenbank mit", async () => {
    const [id] = await add(ben, null, [{ ...zobiris, card_name: "Bildkarte" }]);
    const r = await t.as<{ card_image: string | null; cover_photo_id: string | null }>(
      ana,
      "select card_image, cover_photo_id from public.profile_collection('Ben') where id = $1",
      [id],
    );
    expect(r.rows[0]).toEqual({ card_image: "https://assets.tcgdex.net/de/me/me06/060", cover_photo_id: null });
  });
});
