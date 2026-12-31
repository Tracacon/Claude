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

/**
 * Für welche Ausgabe gilt der gezeigte Preis? Cardmarket trennt nur Reverse Holo.
 * open: noch nichts gewählt, normal_missing: nur ein Preis für Reverse Holo bekannt, reverse_missing / first_edition: es gibt nur den Preis der normalen Ausgabe.
 */
export type PriceScope = "open" | "normal" | "reverse" | "reverse_missing" | "first_edition" | "normal_missing";

export function priceScope(prices: CardPrices, variant: string | null | undefined): PriceScope | null {
  const picked = pricesFor(prices, variant);
  if (!picked) return prices.reverse ? "normal_missing" : null;
  if (!variant) return "open";
  if (variant === "reverse_holo") return picked.reverse ? "reverse" : "reverse_missing";
  return variant === "first_edition" ? "first_edition" : "normal";
}

export type ReferenceBasis = "trend" | "avg30" | "avg7" | "avg1";

export type ReferencePrice = {
  price: number;
  basis: ReferenceBasis;
};

const positive = (v: number | null | undefined): v is number =>
  typeof v === "number" && Number.isFinite(v) && v > 0;

/**
 * Robuster Cardmarket-Richtwert aus zusammengefassten Verkaufswerten (Preistrend, sonst 30/7/1-Tage-Schnitt).
 * Das EU-Mindestangebot (`low`) wird bewusst NIE als Richt- oder Sammlungswert verwendet.
 */
export function referencePrice(set: PriceSet): ReferencePrice | null {
  if (positive(set.trend)) return { price: set.trend, basis: "trend" };
  if (positive(set.avg30)) return { price: set.avg30, basis: "avg30" };
  if (positive(set.avg7)) return { price: set.avg7, basis: "avg7" };
  if (positive(set.avg1)) return { price: set.avg1, basis: "avg1" };
  return null;
}

/**
 * Erkennt krasse Ausreißer beim EU-Mindestangebot (z. B. 0,20 € im Ausland oder schlechter Zustand bei 8 € Richtwert).
 * Erst ab 1 € Richtwert, damit günstige Standardkarten nicht unnötig warnen.
 */
export function isLowOutlier(set: PriceSet): boolean {
  const ref = referencePrice(set);
  if (!ref || !positive(set.low) || ref.price < 1) return false;
  return set.low < ref.price * 0.4;
}

export type CollectionValueSource = "listing_price" | "estimated" | "cardmarket";

export type CollectionItemValuation = {
  /** Gesamtwert dieses Eintrags in Cent */
  totalCents: number;
  /** Stückwert in Cent */
  unitCents: number;
  source: CollectionValueSource;
  basis?: ReferenceBasis;
};

export type CollectionValuationInput = {
  status?: string | null;
  offer?: string | null;
  quantity?: number | null;
  /** Eingetragener Inseratspreis in Cent (zählt nur bei aktivem/reserviertem Verkauf oder Verkauf/Tausch, nie bei Geschenk) */
  listingPriceCents?: number | null;
  /** Nur true, wenn listingPriceCents ausdrücklich als Stückpreis gespeichert ist; verhindert Doppelmultiplikation */
  listingPriceIsUnit?: boolean;
  /** Eigener Schätzwert pro Stück in Cent (für Sonderfälle wie Grading, One Piece, Ausreißer) */
  estimatedValueCents?: number | null;
  prices?: CardPrices | null;
  variant?: string | null;
};

/**
 * Berechnet den Wert eines Sammlungseintrags in fester Reihenfolge:
 * 1. Inserat-Verkaufspreis (nur bei status "active"/"reserved" und "sell"/"sell_or_trade", nie bei Geschenk/done/removed/leerem Status; bei Menge > 1 ohne Doppelmultiplikation)
 * 2. Eigener Schätzwert pro Stück × Stückzahl
 * 3. Cardmarket-Richtwert der passenden Variante (ohne EU-/ungefiltertes Tiefstangebot; Reverse Holo fällt bei fehlenden Reverse-Daten NICHT auf Normal zurück) × Stückzahl
 * 4. sonst null (unbewertet)
 */
export function resolveCollectionItemValue(item: CollectionValuationInput): CollectionItemValuation | null {
  const qty = typeof item.quantity === "number" && Number.isInteger(item.quantity) && item.quantity > 0 ? item.quantity : 1;
  const isSaleListing =
    (item.status === "active" || item.status === "reserved") &&
    (item.offer === "sell" || item.offer === "sell_or_trade");

  if (isSaleListing && positive(item.listingPriceCents)) {
    const raw = Math.round(item.listingPriceCents);
    const totalCents = item.listingPriceIsUnit ? raw * qty : raw;
    const unitCents = item.listingPriceIsUnit ? raw : Math.round(totalCents / qty);
    return { totalCents, unitCents, source: "listing_price" };
  }

  if (positive(item.estimatedValueCents)) {
    const unitCents = Math.round(item.estimatedValueCents);
    return { totalCents: unitCents * qty, unitCents, source: "estimated" };
  }

  const priceSet = item.prices
    ? item.variant === "reverse_holo"
      ? item.prices.reverse
      : item.prices.normal
    : null;
  const ref = priceSet ? referencePrice(priceSet) : null;
  if (ref) {
    const unitCents = Math.round(ref.price * 100);
    return { totalCents: unitCents * qty, unitCents, source: "cardmarket", basis: ref.basis };
  }

  return null;
}

/** Abweichung des Preistrends vom 30-Tage-Schnitt in ganzen Prozent (null, wenn nicht berechenbar) */
export function trendVs30(set: PriceSet): number | null {
  if (!set.trend || !set.avg30) return null;
  return Math.round((set.trend / set.avg30 - 1) * 100);
}
