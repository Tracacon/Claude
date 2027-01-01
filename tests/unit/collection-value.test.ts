import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CachedPriceRow } from "@/lib/collection-value";

const mocks = vi.hoisted(() => ({
  getCardPricesResult: vi.fn(),
  userRpc: vi.fn(),
  adminRpc: vi.fn(),
  hasServiceKey: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/card-prices", () => ({ getCardPricesResult: mocks.getCardPricesResult }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.userRpc }) }));
vi.mock("@/lib/service", () => ({
  hasServiceKey: mocks.hasServiceKey,
  serviceClient: () => ({ rpc: mocks.adminRpc }),
}));

const {
  buildCollectionValuation,
  cacheRowToCardPrices,
  getCollectionValuation,
  isCacheStale,
  isRefreshableTcgdexRef,
} = await import("@/lib/collection-value");

beforeEach(() => {
  vi.resetAllMocks();
  mocks.hasServiceKey.mockReturnValue(true);
});

describe("Sammlungswert-Aggregation & Refresh-Sicherheit (Paket B)", () => {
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

  it("summiert nach Priorität, gruppiert nach Bindern und liefert Top-Karten sowie Teilabdeckung", () => {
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
      history: [{ day: "2026-12-15", totalCents: 48100, valuedCount: 6, cardCount: 8, basisHash: "abc" }],
    });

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

    const visitorSummary = buildCollectionValuation(items, {
      isOwner: false,
      publicEnabled: true,
      history: [{ day: "2026-12-15", totalCents: 48100, valuedCount: 6, cardCount: 8, basisHash: "abc" }],
    });
    expect(visitorSummary.history).toEqual([]);
    expect(visitorSummary.publicEnabled).toBeNull();
    expect(visitorSummary.topItems).toEqual([]);
    expect(visitorSummary.ownerItems).toEqual([]);
    // Beim Eigentümer stehen unbewertete Karten zum schnellen Nachpflegen ganz oben
    expect(ownerSummary.ownerItems[0]?.id).toBe("4");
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

  it("schreibt bei fehlgeschlagenem Anbieterabruf oder Cache-Fehler keinen Tages-Snapshot", async () => {
    const staleItem = {
      id: "1",
      title: "Enton 054/165",
      tcg: "pokemon",
      kind: "single",
      offer: "trade",
      status: "collection",
      quantity: 1,
      price_cents: null,
      estimated_value_cents: null,
      card_ref: "tcgdex:sv03.5-054",
      variant: "normal",
      binder_id: null,
      owner_id: "u1",
      card_image: null,
      cover_photo_id: null,
      cache: null,
    };

    // Fall 1: TCGdex liefert null (Anbieterfehler)
    mocks.getCardPricesResult.mockResolvedValueOnce({ status: "unavailable" });
    mocks.userRpc.mockImplementation(async (fn: string) => {
      if (fn === "get_collection_valuation_data") {
        return { data: { allowed: true, is_owner: true, public_enabled: false, items: [staleItem], public_summary: null }, error: null };
      }
      if (fn === "my_collection_value_history") return { data: [], error: null };
      return { data: true, error: null };
    });

    const failedFetch = await getCollectionValuation("Ana");
    expect(failedFetch?.stalePendingCount).toBe(1);
    expect(mocks.adminRpc).not.toHaveBeenCalled();
    expect(mocks.userRpc).not.toHaveBeenCalledWith("capture_my_collection_value_snapshot");

    // Fall 2: TCGdex liefert Preis, aber Cache-Write schlägt fehl → ebenfalls kein Snapshot
    vi.clearAllMocks();
    mocks.hasServiceKey.mockReturnValue(true);
    mocks.getCardPricesResult.mockResolvedValueOnce({status: "ok", prices: {
      updated: "2026-12-15T08:00:00.000Z",
      idProduct: 733555,
      normal: { trend: 8, low: 0.2, avg1: 7.5, avg7: 7.9, avg30: 8.2 },
      reverse: null,
    }});
    mocks.adminRpc.mockResolvedValueOnce({ error: { message: "db error" } });
    mocks.userRpc.mockImplementation(async (fn: string) => {
      if (fn === "get_collection_valuation_data") {
        return { data: { allowed: true, is_owner: true, public_enabled: false, items: [staleItem], public_summary: null }, error: null };
      }
      if (fn === "my_collection_value_history") return { data: [], error: null };
      return { data: true, error: null };
    });

    const failedWrite = await getCollectionValuation("Ana");
    expect(failedWrite?.stalePendingCount).toBe(1);
    expect(mocks.adminRpc).toHaveBeenCalledWith("upsert_card_price_cache", expect.objectContaining({ p_card_ref: "tcgdex:sv03.5-054", p_normal_trend_cents: 800 }));
    expect(mocks.userRpc).not.toHaveBeenCalledWith("capture_my_collection_value_snapshot");

    // Fall 3: Preisabruf UND Server-Cache-Write klappen → serverseitiger Snapshot wird ausgelöst
    vi.clearAllMocks();
    mocks.hasServiceKey.mockReturnValue(true);
    mocks.getCardPricesResult.mockResolvedValueOnce({status: "ok", prices: {
      updated: "2026-12-15T08:00:00.000Z",
      idProduct: 733555,
      normal: { trend: 8, low: 0.2, avg1: 7.5, avg7: 7.9, avg30: 8.2 },
      reverse: null,
    }});
    mocks.adminRpc.mockResolvedValueOnce({ error: null });
    mocks.userRpc.mockImplementation(async (fn: string) => {
      if (fn === "get_collection_valuation_data") {
        return { data: { allowed: true, is_owner: true, public_enabled: false, items: [staleItem], public_summary: null }, error: null };
      }
      if (fn === "capture_my_collection_value_snapshot") return { data: true, error: null };
      if (fn === "my_collection_value_history") {
        return { data: [{ day: "2026-12-16", total_cents: 800, valued_count: 1, card_count: 1, basis_hash: "h1" }], error: null };
      }
      return { data: null, error: null };
    });

    const ok = await getCollectionValuation("Ana");
    expect(ok?.stalePendingCount).toBe(0);
    expect(ok?.totalCents).toBe(800);
    expect(mocks.userRpc).toHaveBeenCalledWith("capture_my_collection_value_snapshot");
    expect(ok?.history).toEqual([{ day: "2026-12-16", totalCents: 800, valuedCount: 1, cardCount: 1, basisHash: "h1" }]);
  });

  it("speichert definitiv unbepreiste Karten negativ und lässt nachfolgende Karten sowie Verlauf weiterlaufen", async () => {
    const items = Array.from({ length: 10 }, (_, i) => ({
      id: `${i}`, title: `Karte ${i}`, tcg: "pokemon", kind: "single", offer: "trade", status: "collection", quantity: 1,
      price_cents: null, estimated_value_cents: null, card_ref: `tcgdex:promo-${i}`, variant: "normal", binder_id: null,
      owner_id: "u1", card_image: null, cover_photo_id: null, cache: null as CachedPriceRow | null,
    }));
    const priced = { updated: null, idProduct: 123, normal: { trend: 3, low: null, avg1: null, avg7: null, avg30: null }, reverse: null };
    mocks.getCardPricesResult.mockImplementation(async (ref: string) => ({ status: "ok", prices: ref === "tcgdex:promo-9" ? priced : null }));
    mocks.userRpc.mockImplementation(async (fn: string) => fn === "get_collection_valuation_data"
      ? { data: { allowed: true, is_owner: true, public_enabled: false, items }, error: null }
      : { data: [], error: null });
    mocks.adminRpc.mockImplementation(async (_fn: string, args: Record<string, unknown>) => {
      const item = items.find((entry) => entry.card_ref === args.p_card_ref)!;
      item.cache = { ...baseCache, id_product: args.p_id_product as number | null, normal_trend_cents: args.p_normal_trend_cents as number | null,
        normal_avg30_cents: null, normal_avg7_cents: null, normal_avg1_cents: null, normal_low_cents: null,
        reverse_trend_cents: null, reverse_avg30_cents: null, reverse_avg7_cents: null, reverse_low_cents: null,
        source_updated_at: null, fetched_at: new Date().toISOString() };
      return { error: null };
    });
    expect((await getCollectionValuation("Ana"))?.stalePendingCount).toBe(2);
    expect(mocks.adminRpc).toHaveBeenCalledTimes(8);
    expect(mocks.adminRpc).toHaveBeenCalledWith("upsert_card_price_cache", expect.objectContaining({ p_card_ref: "tcgdex:promo-0", p_id_product: null, p_normal_trend_cents: null }));
    expect(mocks.userRpc).not.toHaveBeenCalledWith("capture_my_collection_value_snapshot");
    const after = await getCollectionValuation("Ana");
    expect(after?.stalePendingCount).toBe(0);
    expect(after?.valuedCards).toBe(1);
    expect(after?.unvaluedCards).toBe(9);
    expect(after?.totalCents).toBe(300);
    expect(mocks.userRpc).toHaveBeenCalledWith("capture_my_collection_value_snapshot");
    expect(mocks.adminRpc).toHaveBeenCalledTimes(10);
  });

});
