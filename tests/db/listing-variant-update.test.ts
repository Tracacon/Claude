// Prüft die Varianten-Aktualisierung auf public.listings unter echten Rollen (authenticated/anon) gegen echtes Postgres.
import { beforeAll, describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const owner = uid(101);
const stranger = uid(102);
let listingId: string;

beforeAll(async () => {
  t = await createDb();
  await t.member(owner, "Kartenhalter");
  await t.member(stranger, "Fremder");

  const created = await t.as<{ create_listing: string }>(owner, "select public.create_listing($1::jsonb)", [
    JSON.stringify({
      title: "Bisaflor-EX XY123",
      tcg: "pokemon",
      kind: "single",
      offer: "trade",
      condition: "near_mint",
      handover_event: true,
      quantity: 2,
      status: "collection",
    }),
  ]);
  listingId = created.rows[0].create_listing;

  await t.as(owner, "select public.set_listing_details($1, $2::jsonb)", [
    listingId,
    JSON.stringify({
      card_ref: "tcgdex:xyp-XY123",
      card_name: "Bisaflor-EX",
      card_name_en: "Venusaur EX",
      card_set: "XY Promokarten",
      card_number: "XY123",
      card_rarity: "Promo",
      card_image: "https://assets.tcgdex.net/en/xy/xyp/XY123/low.webp",
    }),
  ]);
});

describe("Gezieltes variant-Update unter echten DB-Rollen (#248/#272)", () => {
  it("erlaubt dem Eigentümer als authenticated das reine variant-Update mit card_ref-Prüfung ohne andere Kartenfelder zu ändern", async () => {
    const res = await t.as<{ id: string }>(
      owner,
      "update public.listings set variant = $1 where id = $2 and owner_id = $3 and card_ref = $4 returning id",
      ["reverse_holo", listingId, owner, "tcgdex:xyp-XY123"],
    );
    expect(res.rows).toEqual([{ id: listingId }]);

    const row = await t.db.query<{
      card_ref: string;
      card_name: string;
      card_set: string;
      card_number: string;
      card_image: string;
      variant: string | null;
      quantity: number;
    }>(
      "select card_ref, card_name, card_set, card_number, card_image, variant, quantity from public.listings where id = $1",
      [listingId],
    );
    expect(row.rows[0]).toEqual({
      card_ref: "tcgdex:xyp-XY123",
      card_name: "Bisaflor-EX",
      card_set: "XY Promokarten",
      card_number: "XY123",
      card_image: "https://assets.tcgdex.net/en/xy/xyp/XY123/low.webp",
      variant: "reverse_holo",
      quantity: 2,
    });
  });

  it("lässt die Zeile bei abweichender card_ref (Konflikt) unberührt und liefert 0 Zeilen", async () => {
    const res = await t.as<{ id: string }>(
      owner,
      "update public.listings set variant = $1 where id = $2 and owner_id = $3 and card_ref = $4 returning id",
      ["holo", listingId, owner, "tcgdex:xy1-1"],
    );
    expect(res.rows).toEqual([]);

    const check = await t.db.query<{ variant: string | null }>(
      "select variant from public.listings where id = $1",
      [listingId],
    );
    expect(check.rows[0].variant).toBe("reverse_holo");
  });

  it("blockiert fremde authenticated-Nutzer, anon und ungültige Variantenwerte", async () => {
    const foreign = await t.as<{ id: string }>(
      stranger,
      "update public.listings set variant = $1 where id = $2 and card_ref = $3 returning id",
      ["holo", listingId, "tcgdex:xyp-XY123"],
    );
    expect(foreign.rows).toEqual([]);

    await expect(
      t.as(
        null,
        "update public.listings set variant = $1 where id = $2 returning id",
        ["holo", listingId],
      ),
    ).rejects.toThrow(/permission denied/i);

    await expect(
      t.as(
        owner,
        "update public.listings set variant = $1 where id = $2 and owner_id = $3 and card_ref = $4 returning id",
        ["nicht_erlaubt", listingId, owner, "tcgdex:xyp-XY123"],
      ),
    ).rejects.toThrow();

    const check = await t.db.query<{ variant: string | null }>(
      "select variant from public.listings where id = $1",
      [listingId],
    );
    expect(check.rows[0].variant).toBe("reverse_holo");
  });
});
