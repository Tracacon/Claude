/** Preise einer Karte bei Cardmarket (aus der Kartendatenbank TCGdex, einmal am Tag aktualisiert) */
export type PriceSet = {
  /** Preistrend */
  trend: number | null;
  /** Günstigstes Angebot */
  low: number | null;
  /** Durchschnittlicher Verkaufspreis: letzter Tag, 7 Tage, 30 Tage */
  avg1: number | null;
  avg7: number | null;
  avg30: number | null;
};

export type CardPrices = {
  updated: string | null;
  /** Produktnummer bei Cardmarket (für den direkten Link) */
  idProduct: number | null;
  normal: PriceSet | null;
  /** Preise der Reverse-Holo-Ausgabe */
  reverse: PriceSet | null;
};

/** Welche Preise zu einer Variante passen: Reverse Holo hat eigene Preise */
export function pricesFor(prices: CardPrices, variant: string | null | undefined): { set: PriceSet; reverse: boolean } | null {
  if (variant === "reverse_holo" && prices.reverse) return { set: prices.reverse, reverse: true };
  if (prices.normal) return { set: prices.normal, reverse: false };
  return null;
}

/** Abweichung des Preistrends vom 30-Tage-Schnitt in ganzen Prozent (null, wenn nicht berechenbar) */
export function trendVs30(set: PriceSet): number | null {
  if (!set.trend || !set.avg30) return null;
  return Math.round((set.trend / set.avg30 - 1) * 100);
}
