import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import deMessages from "../../messages/de.json";
import { activeMarkToggles, toggleMarkOption } from "@/lib/quick-mark-logic";

vi.mock("next-intl", () => ({
  useTranslations: (ns: string) => {
    const dict = (deMessages as unknown as Record<string, Record<string, string>>)[ns] ?? {};
    return (key: string) => dict[key] ?? key;
  },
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

const { MarkButtons } = await import("@/components/quick-mark-panel");

describe("3-Schalter-Logik im Binder-Kartenmenü (#248)", () => {
  it("kombiniert Tauschen + Verkaufen zu sell_or_trade und schließt Verschenken strikt aus", () => {
    // Start: collection
    expect(toggleMarkOption("collection", "trade")).toBe("trade");
    expect(toggleMarkOption("collection", "sell")).toBe("sell");
    expect(toggleMarkOption("collection", "gift")).toBe("gift");

    // Tauschen + Verkaufen gleichzeitig anhaken
    expect(toggleMarkOption("trade", "sell")).toBe("sell_or_trade");
    expect(toggleMarkOption("sell", "trade")).toBe("sell_or_trade");

    // Einzeln wieder abwählen
    expect(toggleMarkOption("sell_or_trade", "trade")).toBe("sell");
    expect(toggleMarkOption("sell_or_trade", "sell")).toBe("trade");
    expect(toggleMarkOption("trade", "trade")).toBe("collection");
    expect(toggleMarkOption("sell", "sell")).toBe("collection");
    expect(toggleMarkOption("gift", "gift")).toBe("collection");

    // Verschenken schließt Tauschen & Verkaufen gegenseitig aus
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
    // Beide aktiven Toggles sind als aria-pressed="true" markiert, Verschenken als false
    expect(html.match(/aria-pressed="true"/g)?.length).toBe(2);
    expect(html.match(/aria-pressed="false"/g)?.length).toBe(1);
  });
});
