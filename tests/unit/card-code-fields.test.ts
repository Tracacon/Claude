import { describe, expect, it, vi } from "vitest";
import { resolveSubmittedCardHit } from "@/lib/card-hit-selection";
import type { CardHit } from "@/lib/marketplace";

vi.mock("@/components/card-scanner", () => ({
  CardScanner: () => null,
}));

vi.mock("@/lib/actions/cards", () => ({
  findCardByCode: vi.fn(),
}));

const { cardHitCardmarketHref, pickCardHit } = await import("@/components/card-code-fields");

describe("CardCodeFields Cardmarket-Suche & Trefferauswahl (#248)", () => {
  const hits: CardHit[] = [
    {
      id: "xy1-1",
      name: "Bisaflor-EX",
      name_en: "Venusaur EX",
      set: "XY",
      number: "1/146",
      image: "https://assets.tcgdex.net/de/xy/xy1/1/low.webp",
    },
    {
      id: "xyp-XY123",
      name: "Bisaflor-EX",
      name_en: "Venusaur EX",
      set: "XY Black Star Promos",
      number: "XY123",
      image: "https://assets.tcgdex.net/en/xy/xyp/XY123/low.webp",
    },
  ];

  it("enthält im Cardmarket-Suchlink Name UND Kartennummer (z. B. Venusaur EX XY123)", () => {
    const href = cardHitCardmarketHref(hits[1], "de");
    expect(href).toBe("https://www.cardmarket.com/de/Pokemon/Products/Search?searchString=Venusaur+EX+XY123");

    const enHref = cardHitCardmarketHref(hits[0], "en");
    expect(enHref).toBe("https://www.cardmarket.com/en/Pokemon/Products/Search?searchString=Venusaur+EX+1%2F146");
  });

  it("behält die bereits gespeicherte bzw. gewählte Karte bei mehreren Treffern", () => {
    expect(pickCardHit(hits, "tcgdex:xyp-XY123")?.id).toBe("xyp-XY123");
    expect(pickCardHit(hits, "xyp-XY123")?.id).toBe("xyp-XY123");
    expect(pickCardHit(hits, "unbekannt")?.id).toBe("xy1-1");
    expect(pickCardHit(hits, null)?.id).toBe("xy1-1");
    expect(pickCardHit([], "xyp-XY123")).toBeNull();
  });

  it("speichert beim erneuten Nachschlagen NIEMALS still Ersatztreffer 1, wenn eine gewählte Karten-ID fehlt", () => {
    expect(resolveSubmittedCardHit(hits, "xyp-XY123")?.id).toBe("xyp-XY123");
    expect(resolveSubmittedCardHit(hits, "tcgdex:xyp-XY123")?.id).toBe("xyp-XY123");
    // Explizit gewählte ID fehlt in der neuen Trefferliste → null (kein stiller Rückfall auf xy1-1!)
    expect(resolveSubmittedCardHit(hits, "xyp-XY999")).toBeNull();
    // Ohne explizite Auswahl greift wie bisher der erste Treffer
    expect(resolveSubmittedCardHit(hits, "")?.id).toBe("xy1-1");
    expect(resolveSubmittedCardHit(hits, null)?.id).toBe("xy1-1");
    expect(resolveSubmittedCardHit([], null)).toBeNull();
  });
});
