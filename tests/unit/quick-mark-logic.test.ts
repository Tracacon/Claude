import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import deMessages from "../../messages/de.json";
import { activeMarkToggles, resolveSheetCardPrice, toggleMarkOption } from "@/lib/quick-mark-logic";

vi.mock("next-intl", () => ({
  useTranslations: (ns: string) => {
    const dict = (deMessages as unknown as Record<string, Record<string, string>>)[ns] ?? {};
    return (key: string, values?: Record<string, string | number>) => {
      let text = dict[key] ?? key;
      if (values) {
        for (const [k, v] of Object.entries(values)) text = text.replaceAll(`{${k}}`, String(v));
      }
      return text;
    };
  },
  useFormatter: () => ({
    number: (v: number) => `${v.toFixed(2).replace(".", ",")} €`,
  }),
}));

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("@/components/pending-link", () => ({
  PendingLink: ({ href, children }: { href: string; children: React.ReactNode }) =>
    React.createElement("a", { href }, children),
}));

vi.mock("@/lib/actions/listings", () => ({
  quickMark: vi.fn(),
}));

vi.mock("@/lib/actions/binders", () => ({ addToBinder: vi.fn(), autosaveBinder: vi.fn() }));

const { MarkButtons } = await import("@/components/quick-mark-panel");
const { QuickMarkSheetBody } = await import("@/components/binder/quick-mark-sheet");

describe("3-Schalter-Logik & Preis-Kachel im Binder-Kartenmenü (#248)", () => {
  it("kombiniert Tauschen + Verkaufen zu sell_or_trade und schließt Verschenken strikt aus", () => {
    expect(toggleMarkOption("collection", "trade")).toBe("trade");
    expect(toggleMarkOption("collection", "sell")).toBe("sell");
    expect(toggleMarkOption("collection", "gift")).toBe("gift");

    expect(toggleMarkOption("trade", "sell")).toBe("sell_or_trade");
    expect(toggleMarkOption("sell", "trade")).toBe("sell_or_trade");

    expect(toggleMarkOption("sell_or_trade", "trade")).toBe("sell");
    expect(toggleMarkOption("sell_or_trade", "sell")).toBe("trade");
    expect(toggleMarkOption("trade", "trade")).toBe("collection");
    expect(toggleMarkOption("sell", "sell")).toBe("collection");
    expect(toggleMarkOption("gift", "gift")).toBe("collection");

    expect(toggleMarkOption("trade", "gift")).toBe("gift");
    expect(toggleMarkOption("sell", "gift")).toBe("gift");
    expect(toggleMarkOption("sell_or_trade", "gift")).toBe("gift");
    expect(toggleMarkOption("gift", "trade")).toBe("trade");
    expect(toggleMarkOption("gift", "sell")).toBe("sell");
  });

  it("mappt aktive Schalter für jeden gespeicherten Zustand eindeutig", () => {
    expect(activeMarkToggles("collection")).toEqual({ trade: false, sell: false, gift: false });
    expect(activeMarkToggles("trade")).toEqual({ trade: true, sell: false, gift: false });
    expect(activeMarkToggles("sell")).toEqual({ trade: false, sell: true, gift: false });
    expect(activeMarkToggles("sell_or_trade")).toEqual({ trade: true, sell: true, gift: false });
    expect(activeMarkToggles("gift")).toEqual({ trade: false, sell: false, gift: true });
  });

  it("rendert genau 3 Schalter ohne 'Verkaufen oder Tauschen'-Button und übergibt das Formularfeld sauber", () => {
    const html = renderToStaticMarkup(
      React.createElement(MarkButtons, {
        value: "sell_or_trade",
        onPick: () => {},
        name: "offer",
      }),
    );

    expect(html.match(/<button /g)?.length).toBe(3);
    expect(html).toContain('type="hidden" name="offer" value="sell_or_trade"');
    expect(html).toContain("Tauschen");
    expect(html).toContain("Verkaufen");
    expect(html).toContain("Verschenken");
    expect(html).not.toContain("Verkaufen oder Tauschen");
    expect(html).not.toContain(">Sammlung<");
    expect(html.match(/aria-pressed="true"/g)?.length).toBe(2);
    expect(html.match(/aria-pressed="false"/g)?.length).toBe(1);
  });

  it("wechselt beim Ausschalten von 'Verkaufen' sofort auf Schätz-/Markt-Fallback oder unbekannt und kennzeichnet Gesamtwerte bei mehreren Exemplaren", () => {
    // Aktiv zum Verkauf (50 €) mit Markt-Fallback (8 €)
    expect(
      resolveSheetCardPrice({
        mark: "sell",
        price_cents: 5000,
        quantity: 1,
        fallback_value_cents: 800,
        fallback_value_source: "cardmarket",
      }),
    ).toEqual({ cents: 5000, source: "listing_price", isTotalForMultiple: false });

    // Verkauf ausgeschaltet (nur Sammlung / Tauschen) → sofort Fallback (8 € Richtwert), NIEMALS alter 50-€-Verkaufspreis
    expect(
      resolveSheetCardPrice({
        mark: null,
        price_cents: null,
        quantity: 1,
        fallback_value_cents: 800,
        fallback_value_source: "cardmarket",
      }),
    ).toEqual({ cents: 800, source: "cardmarket", isTotalForMultiple: false });

    // Verkauf ausgeschaltet ohne Fallback → unbekannt (null)
    expect(
      resolveSheetCardPrice({
        mark: "trade",
        price_cents: null,
        quantity: 1,
        fallback_value_cents: null,
        fallback_value_source: null,
      }),
    ).toEqual({ cents: null, source: null, isTotalForMultiple: false });

    // Render-Test: Verkauf → Tauschen mit 2 Exemplaren zeigt sofort „Richtwert · gesamt (×2)“
    const cardBase = {
      id: "c1",
      title: "Bisaflor EX XY123",
      front: null,
      pocket: 10,
      quantity: 2,
      offer: "sell",
      negotiable: false,
      fallback_value_cents: 13000,
      fallback_value_source: "estimated" as const,
    };

    const sellingHtml = renderToStaticMarkup(
      React.createElement(QuickMarkSheetBody, {
        card: { ...cardBase, mark: "sell", price_cents: 15000 },
        returnTo: "/u/Dani/binder/b1",
        onClose: () => {},
        onMarked: () => {}, onDeleted: () => {},
      }),
    );
    expect(sellingHtml).toContain("150,00 €");
    expect(sellingHtml).toContain("Verkaufspreis · gesamt (×2)");

    const afterTurnOffHtml = renderToStaticMarkup(
      React.createElement(QuickMarkSheetBody, {
        card: { ...cardBase, mark: null, price_cents: null },
        returnTo: "/u/Dani/binder/b1",
        onClose: () => {},
        onMarked: () => {}, onDeleted: () => {},
      }),
    );
    expect(afterTurnOffHtml).not.toContain("150,00 €");
    expect(afterTurnOffHtml).not.toContain("Verkaufspreis");
    expect(afterTurnOffHtml).toContain("130,00 €");
    expect(afterTurnOffHtml).toContain("Eigener Wert · gesamt (×2)");
    expect(afterTurnOffHtml).toContain("Zurück");

    // Ohne Fallback: nach Ausschalten von Verkauf erscheint „–“ + „Kein Preis“
    const noFallbackHtml = renderToStaticMarkup(
      React.createElement(QuickMarkSheetBody, {
        card: { ...cardBase, quantity: 1, mark: "trade", price_cents: null, fallback_value_cents: null, fallback_value_source: null },
        returnTo: "/u/Dani/binder/b1",
        onClose: () => {},
        onMarked: () => {}, onDeleted: () => {},
      }),
    );
    expect(noFallbackHtml).toContain("Kein Preis");
    expect(noFallbackHtml).not.toContain("150,00 €");
  });
});
