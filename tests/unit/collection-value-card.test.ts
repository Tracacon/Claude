import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import deMessages from "../../messages/de.json";

vi.mock("next-intl", () => {
  const dict = deMessages.CollectionValue as Record<string, string>;
  const t = (key: string, values?: Record<string, string | number>) => {
    let text = dict[key] ?? key;
    if (values) {
      for (const [k, v] of Object.entries(values)) text = text.replaceAll(`{${k}}`, String(v));
    }
    return text;
  };
  return {
    useTranslations: () => t,
    useFormatter: () => ({
      number: (v: number) => `${v.toFixed(2).replace(".", ",")} €`,
      dateTime: (d: Date) => d.toISOString().slice(5, 10),
    }),
  };
});

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) =>
    React.createElement("a", { href, ...rest }, children),
}));

vi.mock("@/lib/actions/collection-value", () => ({
  updateListingEstimatedValue: vi.fn(),
}));

const { CollectionValueCard } = await import("@/components/collection/collection-value-card");

const binders = [
  { id: "b-pub", owner_id: "u1", name: "Kanto Öffentlich", color: "blue" as const, visibility: "public" as const, effect: "none" as const, cover_image: null, position: 0, card_count: 2 },
  { id: "b-priv", owner_id: "u1", name: "Geheim-Tresor", color: "amber" as const, visibility: "private" as const, effect: "none" as const, cover_image: null, position: 1, card_count: 1 },
];

describe("CollectionValueCard Rollen- & Sichtbarkeitsdarstellung (Paket C)", () => {
  it("zeigt fremden Besuchern bei Opt-in nur sichtbare Binder-Summen – ohne Verlauf, Top-Karten, Einzelwerte oder Privatsphäre-Link", () => {
    const html = renderToStaticMarkup(
      React.createElement(CollectionValueCard, {
        binders: [binders[0]],
        valuation: {
          isOwner: false,
          publicEnabled: null,
          totalCents: 1600,
          totalCards: 2,
          valuedCards: 2,
          unvaluedCards: 0,
          unvaluedItems: 0,
          byBinder: [{ binderId: "b-pub", totalCents: 1600, cardCount: 2, valuedCards: 2 }],
          topItems: [],
          ownerItems: [],
          lastUpdatedAt: "2026-12-16T00:00:00.000Z",
          stalePendingCount: 0,
          history: [],
        },
      }),
    );

    expect(html).toContain("Geschätzter Sammlungswert");
    expect(html).toContain("16,00 €");
    expect(html).toContain("Kanto Öffentlich");
    expect(html).toContain("Umfasst nur die für dich sichtbaren Binder");
    // Darf für Besucher/Gäste niemals erscheinen:
    expect(html).not.toContain("Dein privater Verlauf");
    expect(html).not.toContain("Wertvollste Karten");
    expect(html).not.toContain("Eigenen Schätzwert für Sonderfälle eintragen");
    expect(html).not.toContain("/einstellungen/privatsphaere");
    expect(html).not.toContain("Geheim-Tresor");
  });

  it("zeigt dem Eigentümer den privaten Verlauf mit Lücken, Bewertungsgrundlage-Hinweis, Top-Karten und Schätzwert-Editor", () => {
    const html = renderToStaticMarkup(
      React.createElement(CollectionValueCard, {
        binders,
        valuation: {
          isOwner: true,
          publicEnabled: false,
          totalCents: 46600,
          totalCards: 4,
          valuedCards: 3,
          unvaluedCards: 1,
          unvaluedItems: 1,
          byBinder: [
            { binderId: "b-priv", totalCents: 45000, cardCount: 1, valuedCards: 1 },
            { binderId: "b-pub", totalCents: 1600, cardCount: 2, valuedCards: 2 },
            { binderId: null, totalCents: 0, cardCount: 1, valuedCards: 0 },
          ],
          topItems: [
            { id: "c1", title: "Glurak PSA 10", totalCents: 45000, unitCents: 45000, quantity: 1, source: "estimated", image: null, binderId: "b-priv" },
          ],
          ownerItems: [
            { id: "c3", title: "One Piece Marco", quantity: 1, estimatedValueCents: null, currentTotalCents: null, source: null, hasActiveListingPrice: false },
            { id: "c1", title: "Glurak PSA 10", quantity: 1, estimatedValueCents: 45000, currentTotalCents: 45000, source: "estimated", hasActiveListingPrice: false },
          ],
          lastUpdatedAt: "2026-12-16T00:00:00.000Z",
          stalePendingCount: 0,
          history: [
            { day: "2026-12-10", totalCents: 42000, valuedCount: 3, cardCount: 4, basisHash: "h1" },
            { day: "2026-12-11", totalCents: 43000, valuedCount: 3, cardCount: 4, basisHash: "h1" },
            // 12.-14. fehlen → Lücke (2 getrennte SVG-Pfade)
            { day: "2026-12-15", totalCents: 46000, valuedCount: 3, cardCount: 4, basisHash: "h2" },
            { day: "2026-12-16", totalCents: 46600, valuedCount: 3, cardCount: 4, basisHash: "h2" },
          ],
        },
      }),
    );

    expect(html).toContain("466,00 €");
    expect(html).toContain("Nur für dich sichtbar");
    expect(html).toContain("/einstellungen/privatsphaere");
    expect(html).toContain("Dein privater Verlauf");
    expect(html).toContain("30T");
    expect(html).toContain("Geheim-Tresor");
    expect(html).toContain("Glurak PSA 10");
    expect(html).toContain("Eigenen Schätzwert für Sonderfälle eintragen");
    expect(html).toContain("One Piece Marco");
    // 2 getrennte Linien-Pfade wegen Lücke vom 12.-14.12.
    // (Symbole im 24er-Raster zählen nicht mit)
    expect(html.replace(/<svg[^>]*viewBox="0 0 24 24"[\s\S]*?<\/svg>/g, "").match(/<path /g)?.length).toBe(2);
    // Weil sich basisHash (h1 → h2) geändert hat und 3/4 bewertet sind, darf KEINE Rendite (↗/↘) erscheinen
    expect(html).not.toContain("↗");
    expect(html).not.toContain("↘");
    expect(html).toContain("Bestand oder Schätzwerte geändert");
  });

  it("zeigt eine Rendite-Anzeige nur bei unveränderter Basis ohne Bewertungslücke und unterdrückt sie bei Bewertungslücke", () => {
    const cleanHtml = renderToStaticMarkup(
      React.createElement(CollectionValueCard, {
        binders: [binders[0]],
        valuation: {
          isOwner: true,
          publicEnabled: false,
          totalCents: 11250,
          totalCards: 2,
          valuedCards: 2,
          unvaluedCards: 0,
          unvaluedItems: 0,
          byBinder: [{ binderId: "b-pub", totalCents: 11250, cardCount: 2, valuedCards: 2 }],
          topItems: [],
          ownerItems: [],
          lastUpdatedAt: "2026-12-16T00:00:00.000Z",
          stalePendingCount: 0,
          history: [
            { day: "2026-12-15", totalCents: 10000, valuedCount: 2, cardCount: 2, basisHash: "same" },
            { day: "2026-12-16", totalCents: 11250, valuedCount: 2, cardCount: 2, basisHash: "same" },
          ],
        },
      }),
    );
    expect(cleanHtml).toContain("↗ +12,50 € (+12.5 %)");

    const gapHtml = renderToStaticMarkup(
      React.createElement(CollectionValueCard, {
        binders: [binders[0]],
        valuation: {
          isOwner: true,
          publicEnabled: false,
          totalCents: 11250,
          totalCards: 3,
          valuedCards: 2,
          unvaluedCards: 1,
          unvaluedItems: 1,
          byBinder: [{ binderId: "b-pub", totalCents: 11250, cardCount: 3, valuedCards: 2 }],
          topItems: [],
          ownerItems: [],
          lastUpdatedAt: "2026-12-16T00:00:00.000Z",
          stalePendingCount: 0,
          history: [
            { day: "2026-12-15", totalCents: 10000, valuedCount: 2, cardCount: 3, basisHash: "same" },
            { day: "2026-12-16", totalCents: 11250, valuedCount: 2, cardCount: 3, basisHash: "same" },
          ],
        },
      }),
    );
    expect(gapHtml).not.toContain("↗");
    expect(gapHtml).not.toContain("↘");
    expect(gapHtml).toContain("Bewertungslücke im Zeitraum");
  });
});
