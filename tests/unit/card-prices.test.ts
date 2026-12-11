// Cardmarket-Preise aus der Kartendatenbank (ohne echtes Internet)
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { parsePricing, getCardPrices } = await import("@/lib/card-prices");
const { pricesFor, trendVs30 } = await import("@/lib/card-prices-shared");
const { cardmarketProductUrl } = await import("@/lib/cardmarket");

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
