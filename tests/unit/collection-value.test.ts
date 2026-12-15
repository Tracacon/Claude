import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { buildCollectionValuation, cacheRowToCardPrices, isCacheStale, isRefreshableTcgdexRef } = await import(
  "@/lib/collection-value"
);

describe("Sammlungswert-Aggregation (Paket B)", () => {
  const baseCache = {
    id_product: 733555,
    normal_trend_cents: 800,
    normal_avg30_cents: 820,
    normal_avg7_cents: 790,
    normal_avg1_cents: 750,
    normal_low_cents: 20, // Ausreißer darf nie zählen
    reverse_trend_cents: 1200,
    reverse_avg30_cents: 1100,
    reverse_avg7_cents: null,
    reverse_avg1_cents: null,
    reverse_low_cents: 50,
    source_updated_at: "2026-12-15T08:00:00.000Z",
    fetched_at: "2026-12-15T10:00:00.000Z",
  };

  it("summiert nach Priorität, gruppiert nach Bindern und liefert Top-Karten sowie unbewertete Zähler", () => {
    const items = [
      {
        id: "1",
        title: "Enton 054/165",
        tcg: "pokemon",
        kind: "single",
        offer: "trade",
        status: "collection",
        quantity: 2,
        price_cents: null,
        estimated_value_cents: null,
        card_ref: "tcgdex:sv03.5-054",
        variant: "normal",
        binder_id: "b1",
        owner_id: "u1",
        card_image: "https://assets.tcgdex.net/de/sv/sv03.5/054/low.webp",
        cover_photo_id: null,
        cache: baseCache,
      },
      {
        id: "2",
        title: "Glurak PSA 10",
        tcg: "pokemon",
        kind: "slab",
        offer: "trade",
        status: "collection",
        quantity: 1,
        price_cents: null,
        estimated_value_cents: 45000,
        card_ref: null,
        variant: null,
        binder_id: "b2",
        owner_id: "u1",
        card_image: null,
        cover_photo_id: null,
        cache: null,
      },
      {
        id: "3",
        title: "Pikachu Inserat",
        tcg: "pokemon",
        kind: "single",
        offer: "sell",
        status: "active",
        quantity: 3,
        price_cents: 1500, // Inserat-Gesamtpreis, keine Doppelmultiplikation
        estimated_value_cents: 900,
        card_ref: null,
        variant: null,
        binder_id: "b1",
        owner_id: "u1",
        card_image: null,
        cover_photo_id: null,
        cache: null,
      },
      {
        id: "4",
        title: "One Piece ohne Schätzwert",
        tcg: "one_piece",
        kind: "single",
        offer: "trade",
        status: "collection",
        quantity: 2,
        price_cents: null,
        estimated_value_cents: null,
        card_ref: null,
        variant: null,
        binder_id: null,
        owner_id: "u1",
        card_image: null,
        cover_photo_id: null,
        cache: null,
      },
    ];

    const ownerSummary = buildCollectionValuation(items, {
      isOwner: true,
      publicEnabled: false,
      history: [{ day: "2026-12-15", totalCents: 48100, valuedCount: 6, cardCount: 8 }],
    });

    // 2×800 (Enton) + 45000 (PSA 10) + 1500 (Inserat) = 48100
    expect(ownerSummary.totalCents).toBe(48100);
    expect(ownerSummary.totalCards).toBe(8);
    expect(ownerSummary.valuedCards).toBe(6);
    expect(ownerSummary.unvaluedCards).toBe(2);
    expect(ownerSummary.unvaluedItems).toBe(1);
    expect(ownerSummary.publicEnabled).toBe(false);
    expect(ownerSummary.history).toHaveLength(1);
    expect(ownerSummary.byBinder.map((b) => [b.binderId, b.totalCents])).toEqual([
      ["b2", 45000],
      ["b1", 3100],
      [null, 0],
    ]);
    expect(ownerSummary.topItems.map((x) => [x.id, x.totalCents, x.source])).toEqual([
      ["2", 45000, "estimated"],
      ["1", 1600, "cardmarket"],
      ["3", 1500, "listing_price"],
    ]);

    // Für fremde Besucher bleiben Verlauf und publicEnabled immer verborgen
    const visitorSummary = buildCollectionValuation(items, {
      isOwner: false,
      publicEnabled: true,
      history: [{ day: "2026-12-15", totalCents: 48100, valuedCount: 6, cardCount: 8 }],
    });
    expect(visitorSummary.history).toEqual([]);
    expect(visitorSummary.publicEnabled).toBeNull();
  });

  it("erkennt aktualisierbare TCGdex-Referenzen und Cache-Alter", () => {
    expect(isRefreshableTcgdexRef("tcgdex:sv03.5-199")).toBe(true);
    expect(isRefreshableTcgdexRef("pokemon-ja:12345")).toBe(false);
    expect(isRefreshableTcgdexRef(null)).toBe(false);
    expect(cacheRowToCardPrices(baseCache)?.normal?.trend).toBe(8);
    expect(isCacheStale(baseCache, Date.parse("2026-12-15T12:00:00.000Z"))).toBe(false);
    expect(isCacheStale(baseCache, Date.parse("2026-12-17T12:00:00.000Z"))).toBe(true);
    expect(isCacheStale(null)).toBe(true);
  });
});
