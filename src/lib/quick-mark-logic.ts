export const MARK_OPTIONS = ["collection", "trade", "sell", "sell_or_trade", "gift"] as const;
export type MarkOption = (typeof MARK_OPTIONS)[number];

export const MARK_TOGGLES = ["trade", "sell", "gift"] as const;
export type MarkToggle = (typeof MARK_TOGGLES)[number];

/**
 * Übersetzt den gespeicherten Angebots-Status in die 3 kombinierbaren Schalter:
 * - Tauschen + Verkaufen können gleichzeitig aktiv sein (`sell_or_trade`)
 * - Verschenken schließt Tauschen und Verkaufen gegenseitig aus
 * - Alle 3 aus = nur in der Sammlung (`collection`)
 */
export function activeMarkToggles(option: MarkOption): Record<MarkToggle, boolean> {
  return {
    trade: option === "trade" || option === "sell_or_trade",
    sell: option === "sell" || option === "sell_or_trade",
    gift: option === "gift",
  };
}

/**
 * Berechnet den nächsten Status beim Antippen eines der 3 Schalter (Tauschen, Verkaufen, Verschenken).
 */
export function toggleMarkOption(current: MarkOption, clicked: MarkToggle): MarkOption {
  const state = activeMarkToggles(current);
  if (clicked === "gift") {
    return state.gift ? "collection" : "gift";
  }
  const nextTrade = clicked === "trade" ? !state.trade : state.trade;
  const nextSell = clicked === "sell" ? !state.sell : state.sell;
  if (nextTrade && nextSell) return "sell_or_trade";
  if (nextTrade) return "trade";
  if (nextSell) return "sell";
  return "collection";
}

export type SheetCardPrice = {
  cents: number | null;
  source: "listing_price" | "estimated" | "cardmarket" | null;
  /** true, wenn der gezeigte Betrag der Gesamtwert mehrerer Exemplare (quantity > 1) ist */
  isTotalForMultiple: boolean;
};

/**
 * Bestimmt Preis und Herkunft für die Preis-Kachel im Binder-Kartenmenü:
 * - Aktiv zum Verkauf markiert (sell / sell_or_trade) mit Preis → Verkaufspreis.
 * - Sobald Verkauf ausgeschaltet wird (collection / trade / gift) → sofortiger Fallback
 *   auf eigenen Schätzwert oder Cardmarket-Richtwert (niemals alter Verkaufspreis), sonst unbekannt.
 */
export function resolveSheetCardPrice(card: {
  mark: string | null;
  price_cents: number | null;
  quantity: number;
  fallback_value_cents?: number | null;
  fallback_value_source?: "estimated" | "cardmarket" | null;
}): SheetCardPrice {
  const multiple = Number.isInteger(card.quantity) && card.quantity > 1;
  if ((card.mark === "sell" || card.mark === "sell_or_trade") && card.price_cents !== null && card.price_cents > 0) {
    return {
      cents: card.price_cents,
      source: "listing_price",
      isTotalForMultiple: multiple,
    };
  }
  if (
    card.fallback_value_cents !== undefined &&
    card.fallback_value_cents !== null &&
    card.fallback_value_cents > 0 &&
    card.fallback_value_source
  ) {
    return {
      cents: card.fallback_value_cents,
      source: card.fallback_value_source,
      isTotalForMultiple: multiple,
    };
  }
  return { cents: null, source: null, isTotalForMultiple: false };
}
