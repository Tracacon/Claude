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
