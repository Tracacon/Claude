// Cardmarket-Preise aus der Kartendatenbank (ohne echtes Internet)
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { parsePricing, getCardPrices, getCardPricesResult } = await import("@/lib/card-prices");
const { isLowOutlier, pricesFor, priceScope, referencePrice, resolveCollectionItemValue, trendVs30 } = await import("@/lib/card-prices-shared");
const { cardmarketGameForTcg, cardmarketListingLink, cardmarketProductUrl } = await import("@/lib/cardmarket");

afterEach(() => vi.unstubAllGlobals());

// Echte Antwort der Kartendatenbank (Glurak-ex, 151, Stand 05.12.2026)
const glurak = {
  id: "sv03.5-199",
  pricing: {
    cardmarket: {
      updated: "2026-12-05T15:42:07.464Z",
      unit: "EUR",
      idProduct: 733794,
      avg: 337.11,
      low: 199,
      trend: 282.39,
      avg1: 250,
      avg7: 283.32,
      avg30: 306.47,
      "avg-holo": null,
      "low-holo": null,
      "trend-holo": 0,
      "avg1-holo": null,
      "avg7-holo": null,
      "avg30-holo": null,
    },
  },
};

describe("Cardmarket-Preise", () => {
  it("liest Preise und Produktnummer, 0 und null gelten als „kein Preis“", () => {
    const p = parsePricing(glurak)!;
    expect(p.idProduct).toBe(733794);
    expect(p.updated).toBe("2026-12-05T15:42:07.464Z");
    expect(p.normal).toEqual({ trend: 282.39, low: 199, avg1: 250, avg7: 283.32, avg30: 306.47 });
    expect(p.reverse).toBeNull();
  });

  it("Reverse Holo hat eigene Preise", () => {
    const p = parsePricing({ pricing: { cardmarket: { unit: "EUR", idProduct: 5, trend: 0.2, "trend-holo": 1.5, "avg30-holo": 1.2 } } })!;
    expect(pricesFor(p, "reverse_holo")).toEqual({ set: { trend: 1.5, low: null, avg1: null, avg7: null, avg30: 1.2 }, reverse: true });
    expect(pricesFor(p, "holo")?.reverse).toBe(false);
    expect(pricesFor(p, null)?.set.trend).toBe(0.2);
  });

  it("ohne Preise, mit Unsinn oder fremder Währung → null", () => {
    expect(parsePricing({})).toBeNull();
    expect(parsePricing({ pricing: { cardmarket: null } })).toBeNull();
    expect(parsePricing({ pricing: { cardmarket: { unit: "USD", trend: 3 } } })).toBeNull();
    expect(parsePricing({ pricing: { cardmarket: { idProduct: "x", trend: "teuer" } } })).toBeNull();
  });

  it("Trend im Vergleich zu 30 Tagen", () => {
    expect(trendVs30(parsePricing(glurak)!.normal!)).toBe(-8);
    expect(trendVs30({ trend: 2, low: null, avg1: null, avg7: null, avg30: null })).toBeNull();
  });

  it("direkter Link zur Karte", () => {
    expect(cardmarketProductUrl(733794, "de")).toBe("https://www.cardmarket.com/de/Pokemon/Products?idProduct=733794");
    expect(cardmarketProductUrl(733794, "ja")).toBe("https://www.cardmarket.com/en/Pokemon/Products?idProduct=733794");
  });

  it("fragt die Kartendatenbank einmal und merkt sich das Ergebnis; ungültige Kennungen gar nicht", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(glurak), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect((await getCardPrices("tcgdex:sv03.5-199"))?.idProduct).toBe(733794);
    expect((await getCardPrices("sv03.5-199"))?.idProduct).toBe(733794);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toMatch(/\/en\/cards\/sv03\.5-199$/);
    expect(await getCardPrices("../../etwas")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("Fehler der Kartendatenbank → null, ohne es sich zu merken", async () => {
    const fetchMock = vi.fn(async () => new Response("kaputt", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await getCardPrices("me06-060")).toBeNull();
    expect(await getCardPrices("me06-060")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("unterscheidet bestätigte fehlende Preise von Netzfehlern", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "promo-no-price" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await getCardPricesResult("tcgdex:promo-no-price")).toEqual({ status: "ok", prices: null });
    expect(await getCardPricesResult("tcgdex:promo-no-price")).toEqual({ status: "ok", prices: null });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockImplementation(async () => new Response("error", { status: 503 }));
    expect(await getCardPricesResult("tcgdex:promo-temporary-error")).toEqual({ status: "unavailable" });
    expect(await getCardPricesResult("tcgdex:promo-temporary-error")).toEqual({ status: "unavailable" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

});

describe("Cardmarket-Link vorgefiltert", async () => {
  const { cardmarketFilter } = await import("@/lib/cardmarket");
  const base = "https://www.cardmarket.com/de/Pokemon/Products?idProduct=5";
  it("Sprache und Reverse Holo", () => {
    expect(cardmarketFilter(base, { language: "de", variant: "reverse_holo" })).toBe(`${base}&language=3&isReverseHolo=Y`);
    expect(cardmarketFilter(base, { language: "ja", variant: "normal" })).toBe(`${base}&language=7`);
    expect(cardmarketFilter(base, { language: "en", variant: "first_edition" })).toBe(`${base}&language=1&isFirstEd=Y`);
  });
  it("Mindest-Zustand in der Reihenfolge von Cardmarket", () => {
    expect(cardmarketFilter(base, { condition: "mint" })).toBe(`${base}&minCondition=1`);
    expect(cardmarketFilter(base, { language: "de", variant: "reverse_holo", condition: "near_mint" })).toBe(`${base}&language=3&minCondition=2&isReverseHolo=Y`);
    expect(cardmarketFilter(base, { condition: "poor" })).toBe(`${base}&minCondition=7`);
    expect(cardmarketFilter(base, { condition: "unbekannt" })).toBe(base);
  });
  it("Zustände passen zu CONDITIONS", async () => {
    const { CONDITIONS } = await import("@/lib/marketplace");
    CONDITIONS.forEach((c, i) => expect(cardmarketFilter(base, { condition: c })).toBe(`${base}&minCondition=${i + 1}`));
  });
  it("ohne bekannte Angaben bleibt der Link gleich", () => {
    expect(cardmarketFilter(base, {})).toBe(base);
    expect(cardmarketFilter(base, { language: "other", variant: "holo" })).toBe(base);
  });
});

describe("Cardmarket-Link ohne Preis (One Piece, japanische Karten)", async () => {
  const { cardmarketLookupUrl } = await import("@/lib/cardmarket");
  const { englishCardName } = await import("@/lib/pokemon-names");
  const { hasPriceSource, isOnePieceId } = await import("@/lib/card-game-pick");

  it("One Piece: Suche nach der Kartennummer mit Sprache und Zustand", () => {
    expect(cardmarketLookupUrl({ name: "Marco", name_en: "Marco", number: "OP01-023", onepiece: true }, "de", { language: "en", condition: "near_mint", variant: "alt_art" }))
      .toBe("https://www.cardmarket.com/de/OnePiece/Products/Search?searchString=OP01-023&language=1&minCondition=2");
  });

  it("japanische Pokémon-Karte: Suche nach dem englischen Namen, Sprache Japanisch", () => {
    expect(cardmarketLookupUrl({ name: "リザードンex", name_en: "Charizard ex", number: "006/165", onepiece: false }, "en", { language: "ja", condition: "excellent", variant: "reverse_holo" }))
      .toBe("https://www.cardmarket.com/en/Pokemon/Products/Search?searchString=Charizard+ex&language=7&minCondition=3&isReverseHolo=Y");
  });

  it("überträgt japanische Kartennamen ins Englische", () => {
    expect(englishCardName("リザードンex")).toBe("Charizard ex");
    expect(englishCardName("かがやくリザードン")).toBe("Charizard");
    expect(englishCardName("ミュウツーV")).toBe("Mewtwo V");
    expect(englishCardName("ピカチュウVMAX")).toBe("Pikachu VMAX");
    expect(englishCardName("博士の研究")).toBeNull();
    expect(englishCardName("Charizard")).toBeNull();
  });

  it("kennt, welche Karten keine Preise haben", () => {
    expect(isOnePieceId("optcg:OP01-023_p1")).toBe(true);
    expect(isOnePieceId("bandai-ja:OP01-023.png")).toBe(true);
    expect(hasPriceSource("jp-36723")).toBe(false);
    expect(hasPriceSource("sv03.5-199")).toBe(true);
  });
});

describe("Richtwert, Ausreißer und Sammlungsbewertung (Paket A)", () => {
  const enton = {
    updated: "2026-12-15T08:00:00.000Z",
    idProduct: 12345,
    normal: { trend: 8.0, low: 0.2, avg1: 7.5, avg7: 7.9, avg30: 8.2 },
    reverse: { trend: 12.5, low: 9.0, avg1: null, avg7: null, avg30: 11.0 },
  };

  it("verwendet nie das EU-Mindestangebot (low) als Richtwert", () => {
    expect(referencePrice({ trend: null, low: 0.2, avg1: null, avg7: null, avg30: null })).toBeNull();
    expect(referencePrice(enton.normal)).toEqual({ price: 8.0, basis: "trend" });
    expect(referencePrice({ trend: null, low: 0.2, avg1: 6.0, avg7: 7.0, avg30: 8.5 })).toEqual({ price: 8.5, basis: "avg30" });
    expect(referencePrice({ trend: null, low: 0.2, avg1: 6.0, avg7: 7.0, avg30: null })).toEqual({ price: 7.0, basis: "avg7" });
    expect(referencePrice({ trend: null, low: 0.2, avg1: 6.0, avg7: null, avg30: null })).toEqual({ price: 6.0, basis: "avg1" });
  });

  it("erkennt extreme Ausreißer beim EU-Mindestangebot ohne Fehlalarme bei Cent-Karten", () => {
    expect(isLowOutlier(enton.normal)).toBe(true);
    expect(isLowOutlier(parsePricing(glurak)!.normal!)).toBe(false);
    expect(isLowOutlier({ trend: 0.05, low: 0.02, avg1: null, avg7: null, avg30: null })).toBe(false);
    expect(isLowOutlier({ trend: null, low: 0.2, avg1: null, avg7: null, avg30: null })).toBe(false);
  });

  it("bewertet in fester Reihenfolge: Inserat-Verkaufspreis, eigener Schätzwert, Richtwert (nie low)", () => {
    // 1. Inserat-Verkaufspreis hat Vorrang (ohne Doppelmultiplikation bei Menge > 1)
    expect(resolveCollectionItemValue({
      status: "active", offer: "sell", quantity: 3, listingPriceCents: 1500, estimatedValueCents: 900, prices: enton,
    })).toEqual({ totalCents: 1500, unitCents: 500, source: "listing_price" });

    // Nur bei explizitem Stückpreis-Flag wird multipliziert
    expect(resolveCollectionItemValue({
      status: "active", offer: "sell_or_trade", quantity: 3, listingPriceCents: 500, listingPriceIsUnit: true, prices: enton,
    })).toEqual({ totalCents: 1500, unitCents: 500, source: "listing_price" });

    // 2. Geschenk ist KEIN Verkaufspreis → fällt auf eigenen Schätzwert bzw. Richtwert zurück
    expect(resolveCollectionItemValue({
      status: "active", offer: "gift", quantity: 2, listingPriceCents: 100, estimatedValueCents: 650, prices: enton,
    })).toEqual({ totalCents: 1300, unitCents: 650, source: "estimated" });
    expect(resolveCollectionItemValue({
      status: "active", offer: "gift", quantity: 2, listingPriceCents: 0, prices: enton,
    })).toEqual({ totalCents: 1600, unitCents: 800, source: "cardmarket", basis: "trend" });

    // 3. Reine Sammlung ignoriert Inseratspreise und nutzt Schätzwert oder Cardmarket-Richtwert × Menge
    expect(resolveCollectionItemValue({
      status: "collection", offer: "sell", quantity: 2, listingPriceCents: 9999, prices: enton, variant: "reverse_holo",
    })).toEqual({ totalCents: 2500, unitCents: 1250, source: "cardmarket", basis: "trend" });

    // 4. done, removed und fehlender Status zählen NICHT als aktiver Inserat-Verkaufspreis
    for (const status of ["done", "removed", null, undefined] as const) {
      expect(resolveCollectionItemValue({
        status, offer: "sell", quantity: 1, listingPriceCents: 9999, prices: enton,
      })).toEqual({ totalCents: 800, unitCents: 800, source: "cardmarket", basis: "trend" });
    }
    expect(resolveCollectionItemValue({
      status: "reserved", offer: "sell", quantity: 1, listingPriceCents: 1200, prices: enton,
    })).toEqual({ totalCents: 1200, unitCents: 1200, source: "listing_price" });

    // 5. Reverse Holo ohne Reverse-Daten fällt im Sammlungswert NICHT auf Normal zurück (unbewertet)
    expect(resolveCollectionItemValue({
      status: "collection", quantity: 1, variant: "reverse_holo", prices: { ...enton, reverse: null },
    })).toBeNull();
    // Mit eigenem Schätzwert greift dieser weiterhin auch bei fehlenden Reverse-Daten
    expect(resolveCollectionItemValue({
      status: "collection", quantity: 2, variant: "reverse_holo", estimatedValueCents: 450, prices: { ...enton, reverse: null },
    })).toEqual({ totalCents: 900, unitCents: 450, source: "estimated" });

    // 6. Wenn nur das ungefilterte niedrigste Angebot existiert → unbewertet (null)
    expect(resolveCollectionItemValue({
      status: "collection", quantity: 1, prices: { updated: null, idProduct: 1, normal: { trend: null, low: 0.2, avg1: null, avg7: null, avg30: null }, reverse: null },
    })).toBeNull();
  });
});

describe("Cardmarket-Link für Inserate (Produkt vs. ehrliche Suche)", () => {
  it("ordnet unterstützte TCGs zu und lässt Sport/Sonstiges aus", () => {
    expect(cardmarketGameForTcg("pokemon")).toBe("Pokemon");
    expect(cardmarketGameForTcg("one_piece")).toBe("OnePiece");
    expect(cardmarketGameForTcg("yugioh")).toBe("YuGiOh");
    expect(cardmarketGameForTcg("magic")).toBe("Magic");
    expect(cardmarketGameForTcg("lorcana")).toBe("Lorcana");
    expect(cardmarketGameForTcg("sports")).toBeNull();
    expect(cardmarketGameForTcg("other")).toBeNull();
  });

  it("eindeutige Produktnummer → direkter Produktlink nur mit vorhandenen Filtern (ohne automatisches Land)", () => {
    expect(cardmarketListingLink({
      tcg: "pokemon", kind: "single", idProduct: 733794, cardName: "Glurak ex", language: "de", condition: "near_mint", variant: "reverse_holo",
    }, "de")).toEqual({
      kind: "product",
      href: "https://www.cardmarket.com/de/Pokemon/Products?idProduct=733794&language=3&minCondition=2&isReverseHolo=Y",
    });
  });

  it("manuelle Eingabe ohne Produktnummer → ehrlicher Suchlink mit Spiel, Name und Nummer ohne erfundene Filter", () => {
    expect(cardmarketListingLink({
      tcg: "pokemon", kind: "single", cardName: "Enton", cardNameEn: "Psyduck", cardNumber: "054/165", language: "de", condition: "near_mint", variant: "reverse_holo",
    }, "de")).toEqual({
      kind: "search",
      href: "https://www.cardmarket.com/de/Pokemon/Products/Search?searchString=Psyduck+054%2F165",
    });

    // Doppelte Nummer im Namen nicht wiederholen
    expect(cardmarketListingLink({
      tcg: "lorcana", kind: "single", title: "Elsa 207/204", cardNumber: "207/204",
    }, "de")).toEqual({
      kind: "search",
      href: "https://www.cardmarket.com/de/Lorcana/Products/Search?searchString=Elsa+207%2F204",
    });

    // One Piece nutzt die eindeutige Kartennummer
    expect(cardmarketListingLink({
      tcg: "one_piece", kind: "single", cardName: "Marco", cardNumber: "OP01-023", condition: "near_mint",
    }, "de")).toEqual({
      kind: "search",
      href: "https://www.cardmarket.com/de/OnePiece/Products/Search?searchString=OP01-023",
    });

    // Bulk, Konvolute, Zubehör und unbekannte Spiele erhalten keinen unpassenden Link
    expect(cardmarketListingLink({ tcg: "pokemon", kind: "bulk", title: "500 Karten" }, "de")).toBeNull();
    expect(cardmarketListingLink({ tcg: "pokemon", kind: "lot", title: "Sammlung" }, "de")).toBeNull();
    expect(cardmarketListingLink({ tcg: "sports", kind: "single", title: "Topps" }, "de")).toBeNull();
  });
});

describe("Hinweis, für welche Ausgabe der Preis gilt", () => {
  const set = { trend: 1, low: 1, avg1: 1, avg7: 1, avg30: 1 };
  const both = { updated: null, idProduct: 1, normal: set, reverse: { ...set, trend: 3 } };
  it("nennt die passende Ausgabe", () => {
    expect(priceScope(both, null)).toBe("open");
    expect(priceScope(both, "normal")).toBe("normal");
    expect(priceScope(both, "holo")).toBe("normal");
    expect(priceScope(both, "reverse_holo")).toBe("reverse");
  });
  it("sagt ehrlich, wenn es für die Ausgabe keinen eigenen Preis gibt", () => {
    expect(priceScope({ ...both, reverse: null }, "reverse_holo")).toBe("reverse_missing");
    expect(priceScope(both, "first_edition")).toBe("first_edition");
    expect(priceScope({ ...both, normal: null }, null)).toBe("normal_missing");
    expect(priceScope({ ...both, normal: null, reverse: null }, null)).toBeNull();
  });
});
