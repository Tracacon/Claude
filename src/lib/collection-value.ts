import "server-only";
import { getCardPricesResult } from "@/lib/card-prices";
import {
  resolveCollectionItemValue,
  type CardPrices,
  type CollectionValueSource,
  type PriceSet,
} from "@/lib/card-prices-shared";
import { isSupabaseConfigured } from "@/lib/env";
import { collectionImage } from "@/lib/marketplace";
import { hasServiceKey, serviceClient } from "@/lib/service";
import { createClient } from "@/lib/supabase/server";

/** Cache-Einträge nach 24 Stunden sanft erneuern */
const CACHE_MAX_AGE_MS = 24 * 60 * 60_000;
/** Höchstens so viele fehlende/veraltete Karten pro Seitenaufruf bei TCGdex nachladen (Cloudflare-Budget) */
const MAX_REFRESH_PER_LOAD = 8;

export type CachedPriceRow = {
  id_product: number | null;
  normal_trend_cents: number | null;
  normal_avg30_cents: number | null;
  normal_avg7_cents: number | null;
  normal_avg1_cents: number | null;
  normal_low_cents: number | null;
  reverse_trend_cents: number | null;
  reverse_avg30_cents: number | null;
  reverse_avg7_cents: number | null;
  reverse_avg1_cents: number | null;
  reverse_low_cents: number | null;
  source_updated_at: string | null;
  fetched_at: string | null;
};

export type ValuationRawItem = {
  id: string;
  title: string;
  tcg: string;
  kind: string;
  offer: string;
  status: string;
  quantity: number;
  price_cents: number | null;
  estimated_value_cents: number | null;
  card_ref: string | null;
  variant: string | null;
  binder_id: string | null;
  owner_id: string;
  card_image: string | null;
  cover_photo_id: string | null;
  cache: CachedPriceRow | null;
};

type PublicSummaryRpc = {
  total_cents: number | string;
  total_cards: number;
  valued_cards: number;
  unvalued_cards: number;
  unvalued_items: number;
  last_updated_at: string | null;
  by_binder: {
    binder_id: string | null;
    total_cents: number | string;
    card_count: number;
    valued_cards: number;
  }[];
};

type ValuationRpcPayload = {
  allowed: boolean;
  is_owner: boolean;
  public_enabled: boolean | null;
  items: ValuationRawItem[];
  public_summary?: PublicSummaryRpc | null;
};

export type CollectionBinderValue = {
  binderId: string | null;
  totalCents: number;
  cardCount: number;
  valuedCards: number;
};

export type CollectionTopItem = {
  id: string;
  title: string;
  totalCents: number;
  unitCents: number;
  quantity: number;
  source: CollectionValueSource;
  image: string | null;
  binderId: string | null;
};

export type CollectionHistoryPoint = {
  day: string;
  totalCents: number;
  valuedCount: number;
  cardCount: number;
  basisHash: string | null;
};

export type CollectionEditableItem = {
  id: string;
  title: string;
  quantity: number;
  estimatedValueCents: number | null;
  currentTotalCents: number | null;
  source: CollectionValueSource | null;
  hasActiveListingPrice: boolean;
};

export type CollectionValuation = {
  isOwner: boolean;
  /** Nur für den Eigentümer befüllt (zeigt ob der öffentliche Schalter aktiv ist) */
  publicEnabled: boolean | null;
  totalCents: number;
  totalCards: number;
  valuedCards: number;
  unvaluedCards: number;
  unvaluedItems: number;
  byBinder: CollectionBinderValue[];
  topItems: CollectionTopItem[];
  /** Nur für den Eigentümer befüllt (zur Pflege eigener Schätzwerte, unbewertete Karten zuerst); sonst immer leer */
  ownerItems: CollectionEditableItem[];
  lastUpdatedAt: string | null;
  /** Anzahl Karten mit TCGdex-Referenz, deren Tagespreis noch im Cache nachgeladen wird */
  stalePendingCount: number;
  /** Echte historische Tageswerte – ausschließlich für den Eigentümer, sonst immer leer */
  history: CollectionHistoryPoint[];
};

const centsToEur = (cents: number | null | undefined): number | null =>
  typeof cents === "number" && Number.isFinite(cents) && cents > 0 ? Math.round(cents) / 100 : null;

const eurToCents = (eur: number | null | undefined): number | null =>
  typeof eur === "number" && Number.isFinite(eur) && eur > 0 ? Math.round(eur * 100) : null;

function priceSetFromCents(
  trend: number | null,
  avg30: number | null,
  avg7: number | null,
  avg1: number | null,
  low: number | null,
): PriceSet | null {
  const set: PriceSet = {
    trend: centsToEur(trend),
    avg30: centsToEur(avg30),
    avg7: centsToEur(avg7),
    avg1: centsToEur(avg1),
    low: centsToEur(low),
  };
  return Object.values(set).some((v) => v !== null) ? set : null;
}

export function cacheRowToCardPrices(row: CachedPriceRow | null | undefined): CardPrices | null {
  if (!row) return null;
  const normal = priceSetFromCents(
    row.normal_trend_cents,
    row.normal_avg30_cents,
    row.normal_avg7_cents,
    row.normal_avg1_cents,
    row.normal_low_cents,
  );
  const reverse = priceSetFromCents(
    row.reverse_trend_cents,
    row.reverse_avg30_cents,
    row.reverse_avg7_cents,
    row.reverse_avg1_cents,
    row.reverse_low_cents,
  );
  if (!normal && !reverse && !row.id_product) return null;
  return {
    updated: row.source_updated_at,
    idProduct: row.id_product,
    normal,
    reverse,
  };
}

export function isRefreshableTcgdexRef(cardRef: string | null | undefined): cardRef is string {
  return typeof cardRef === "string" && /^tcgdex:[A-Za-z0-9._-]{1,60}$/.test(cardRef);
}

export function isCacheStale(cache: CachedPriceRow | null | undefined, nowMs = Date.now()): boolean {
  if (!cache?.fetched_at) return true;
  const parsed = Date.parse(cache.fetched_at);
  return Number.isNaN(parsed) || nowMs - parsed > CACHE_MAX_AGE_MS;
}

/** Reine Berechnungsfunktion für den Sammlungswert (ohne DB/Netzwerk, direkt unit-testbar). */
export function buildCollectionValuation(
  items: ValuationRawItem[],
  opts: {
    isOwner: boolean;
    publicEnabled: boolean | null;
    refreshedPrices?: Map<string, CardPrices | null>;
    stalePendingCount?: number;
    history?: CollectionHistoryPoint[];
  },
): CollectionValuation {
  let totalCents = 0;
  let totalCards = 0;
  let valuedCards = 0;
  let unvaluedCards = 0;
  let unvaluedItems = 0;
  let lastUpdatedMs = 0;
  let lastUpdatedAt: string | null = null;

  const binderMap = new Map<string | null, CollectionBinderValue>();
  const topCandidates: CollectionTopItem[] = [];
  const ownerItems: CollectionEditableItem[] = [];

  for (const item of items) {
    const qty = Number.isInteger(item.quantity) && item.quantity > 0 ? item.quantity : 1;
    totalCards += qty;

    const prices =
      item.card_ref && opts.refreshedPrices?.has(item.card_ref)
        ? (opts.refreshedPrices.get(item.card_ref) ?? null)
        : cacheRowToCardPrices(item.cache);

    const updatedCandidate = prices?.updated ?? item.cache?.fetched_at ?? null;
    if (updatedCandidate) {
      const ts = Date.parse(updatedCandidate);
      if (!Number.isNaN(ts) && ts > lastUpdatedMs) {
        lastUpdatedMs = ts;
        lastUpdatedAt = updatedCandidate;
      }
    }

    const valuation = resolveCollectionItemValue({
      status: item.status,
      offer: item.offer,
      quantity: qty,
      listingPriceCents: item.price_cents,
      estimatedValueCents: item.estimated_value_cents,
      prices,
      variant: item.variant,
    });

    if (opts.isOwner) {
      ownerItems.push({
        id: item.id,
        title: item.title,
        quantity: qty,
        estimatedValueCents: item.estimated_value_cents ?? null,
        currentTotalCents: valuation?.totalCents ?? null,
        source: valuation?.source ?? null,
        hasActiveListingPrice:
          (item.status === "active" || item.status === "reserved") &&
          (item.offer === "sell" || item.offer === "sell_or_trade") &&
          typeof item.price_cents === "number" &&
          item.price_cents > 0,
      });
    }

    const binderKey = item.binder_id ?? null;
    const binderBucket = binderMap.get(binderKey) ?? {
      binderId: binderKey,
      totalCents: 0,
      cardCount: 0,
      valuedCards: 0,
    };
    binderBucket.cardCount += qty;

    if (valuation) {
      totalCents += valuation.totalCents;
      valuedCards += qty;
      binderBucket.totalCents += valuation.totalCents;
      binderBucket.valuedCards += qty;
      topCandidates.push({
        id: item.id,
        title: item.title,
        totalCents: valuation.totalCents,
        unitCents: valuation.unitCents,
        quantity: qty,
        source: valuation.source,
        image: collectionImage(item),
        binderId: binderKey,
      });
    } else {
      unvaluedCards += qty;
      unvaluedItems += 1;
    }

    binderMap.set(binderKey, binderBucket);
  }

  const byBinder = [...binderMap.values()].sort((a, b) => b.totalCents - a.totalCents || b.cardCount - a.cardCount);
  const topItems = topCandidates.sort((a, b) => b.totalCents - a.totalCents).slice(0, 5);
  ownerItems.sort((a, b) => {
    const aUnvalued = a.currentTotalCents === null ? 0 : 1;
    const bUnvalued = b.currentTotalCents === null ? 0 : 1;
    if (aUnvalued !== bUnvalued) return aUnvalued - bUnvalued;
    return (b.currentTotalCents ?? 0) - (a.currentTotalCents ?? 0) || a.title.localeCompare(b.title);
  });

  return {
    isOwner: opts.isOwner,
    publicEnabled: opts.isOwner ? opts.publicEnabled : null,
    totalCents,
    totalCards,
    valuedCards,
    unvaluedCards,
    unvaluedItems,
    byBinder,
    topItems: opts.isOwner ? topItems : [],
    ownerItems: opts.isOwner ? ownerItems : [],
    lastUpdatedAt,
    stalePendingCount: opts.stalePendingCount ?? 0,
    history: opts.isOwner ? (opts.history ?? []) : [],
  };
}

/**
 * Lädt den Sammlungswert eines Profils serverseitig.
 * - Bei deaktiviertem Schalter und fremdem Betrachter liefert die Funktion strikt null (kein Daten-Leak).
 * - Private Binder werden bereits in SQL ausgeschlossen.
 * - Verlauf und Cache-Refresh laufen ausschließlich für den Eigentümer selbst.
 */
export async function getCollectionValuation(nickname: string): Promise<CollectionValuation | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_collection_valuation_data", { p_nickname: nickname });
  if (error) {
    console.error("get_collection_valuation_data", error.message);
    return null;
  }
  const payload = data as ValuationRpcPayload | null;
  if (!payload?.allowed) return null;

  // Für Nicht-Eigentümer liefert die Datenbank bereits die aggregierte Gesamtsumme sichtbarer Binder –
  // ohne Einzelwerte, ohne Top-Karten, ohne private Binder und ohne Verlauf.
  if (!payload.is_owner) {
    const pub = payload.public_summary;
    if (!pub) return null;
    return {
      isOwner: false,
      publicEnabled: null,
      totalCents: Number(pub.total_cents),
      totalCards: Number(pub.total_cards),
      valuedCards: Number(pub.valued_cards),
      unvaluedCards: Number(pub.unvalued_cards),
      unvaluedItems: Number(pub.unvalued_items),
      byBinder: (pub.by_binder ?? []).map((b) => ({
        binderId: b.binder_id ?? null,
        totalCents: Number(b.total_cents),
        cardCount: Number(b.card_count),
        valuedCards: Number(b.valued_cards),
      })),
      topItems: [],
      ownerItems: [],
      lastUpdatedAt: pub.last_updated_at ?? null,
      stalePendingCount: 0,
      history: [],
    };
  }

  const items = Array.isArray(payload.items) ? payload.items : [];
  const refreshedPrices = new Map<string, CardPrices | null>();
  let stalePendingCount = 0;

  if (payload.is_owner) {
    const staleRefs: string[] = [];
    const seen = new Set<string>();
    for (const item of items) {
      // Nur Karten ohne Inseratspreis/eigenen Schätzwert brauchen den automatischen TCGdex-Cache dringend
      const needsMarket =
        !((item.status === "active" || item.status === "reserved") && (item.offer === "sell" || item.offer === "sell_or_trade") && (item.price_cents ?? 0) > 0) &&
        !((item.estimated_value_cents ?? 0) > 0);
      if (!needsMarket || !isRefreshableTcgdexRef(item.card_ref) || seen.has(item.card_ref)) continue;
      if (isCacheStale(item.cache)) {
        seen.add(item.card_ref);
        staleRefs.push(item.card_ref);
      }
    }

    const batch = staleRefs.slice(0, MAX_REFRESH_PER_LOAD);
    const remainingBeyondBatch = Math.max(0, staleRefs.length - batch.length);
    let failedRefreshes = 0;

    if (batch.length > 0) {
      const admin = hasServiceKey() ? serviceClient() : null;
      await Promise.all(
        batch.map(async (ref) => {
          const result = await getCardPricesResult(ref);
          if (result.status !== "ok") {
            failedRefreshes += 1;
            return;
          }
          const prices = result.prices;
          // Nach einem erfolgreichen Abruf ohne Preise ebenfalls den Cache aktualisieren.
          // Keine erfundenen Null-Euro-Werte; ein Netz-/Anbieterfehler bleibt ein Retry.
          refreshedPrices.set(ref, prices);
          if (!admin) {
            failedRefreshes += 1;
            return;
          }
          const { error: cacheErr } = await admin.rpc("upsert_card_price_cache", {
            p_card_ref: ref,
            p_id_product: prices?.idProduct ?? null,
            p_normal_trend_cents: eurToCents(prices?.normal?.trend),
            p_normal_avg30_cents: eurToCents(prices?.normal?.avg30),
            p_normal_avg7_cents: eurToCents(prices?.normal?.avg7),
            p_normal_avg1_cents: eurToCents(prices?.normal?.avg1),
            p_normal_low_cents: eurToCents(prices?.normal?.low),
            p_reverse_trend_cents: eurToCents(prices?.reverse?.trend),
            p_reverse_avg30_cents: eurToCents(prices?.reverse?.avg30),
            p_reverse_avg7_cents: eurToCents(prices?.reverse?.avg7),
            p_reverse_avg1_cents: eurToCents(prices?.reverse?.avg1),
            p_reverse_low_cents: eurToCents(prices?.reverse?.low),
            p_source_updated_at: prices?.updated ?? null,
          });
          if (cacheErr) {
            console.error("upsert_card_price_cache", cacheErr.message);
            failedRefreshes += 1;
          }
        }),
      );
    }

    stalePendingCount = remainingBeyondBatch + failedRefreshes;
  }

  const summary = buildCollectionValuation(items, {
    isOwner: payload.is_owner,
    publicEnabled: payload.public_enabled,
    refreshedPrices,
    stalePendingCount,
  });

  // Serverseitigen Tages-Snapshot erst schreiben, wenn alle nötigen Marktpreis-Refreshes erfolgreich im Cache liegen
  if (stalePendingCount === 0 && (summary.totalCards === 0 || summary.valuedCards > 0)) {
    const { error: snapErr } = await supabase.rpc("capture_my_collection_value_snapshot");
    if (snapErr) console.error("capture_my_collection_value_snapshot", snapErr.message);
  }

  const { data: histRows, error: histErr } = await supabase.rpc("my_collection_value_history", { p_days: 365 });
  if (histErr) {
    console.error("my_collection_value_history", histErr.message);
    return summary;
  }

  const history: CollectionHistoryPoint[] = ((histRows ?? []) as {
    day: string;
    total_cents: number | string;
    valued_count: number;
    card_count: number;
    basis_hash: string | null;
  }[]).map((row) => ({
    day: String(row.day),
    totalCents: Number(row.total_cents),
    valuedCount: Number(row.valued_count),
    cardCount: Number(row.card_count),
    basisHash: row.basis_hash ?? null,
  }));

  return { ...summary, history };
}

export type OwnerCardValueInfo = {
  /** Aktueller Wert in Cent (Vorrang: Inserat > eigener Wert > Cardmarket-Richtwert) */
  cents: number | null;
  source: CollectionValueSource | null;
  estimatedValueCents: number | null;
  /** Reiner Schätz-/Markt-Fallback ohne aktiven Inseratspreis (für sofortige Aktualisierung beim Ausschalten von „Verkaufen“) */
  fallbackCents: number | null;
  fallbackSource: "estimated" | "cardmarket" | null;
};

/**
 * Leichte Leseabfrage für den eigenen Binder / Bearbeiten-Dialog:
 * Lädt die bereits bekannten Werte pro Karte aus der Datenbank ohne externe TCGdex-Abrufe oder Snapshot-Schreibvorgang.
 * Optional auf einen einzelnen Binder (`binderId`, oder `null` für lose Karten) begrenzbar.
 */
export async function getOwnerCardValueMap(
  nickname: string,
  binderFilter?: string | null,
): Promise<Map<string, OwnerCardValueInfo>> {
  const map = new Map<string, OwnerCardValueInfo>();
  if (!isSupabaseConfigured()) return map;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_collection_valuation_data", { p_nickname: nickname });
  if (error) return map;
  const payload = data as ValuationRpcPayload | null;
  if (!payload?.allowed || !payload.is_owner || !Array.isArray(payload.items)) return map;

  for (const item of payload.items) {
    if (binderFilter !== undefined && item.binder_id !== binderFilter) continue;
    const qty = Number.isInteger(item.quantity) && item.quantity > 0 ? item.quantity : 1;
    const prices = cacheRowToCardPrices(item.cache);
    const resolved = resolveCollectionItemValue({
      status: item.status,
      offer: item.offer,
      listingPriceCents: item.price_cents,
      estimatedValueCents: item.estimated_value_cents,
      quantity: qty,
      variant: item.variant,
      prices,
    });
    const fallback = resolveCollectionItemValue({
      status: "collection",
      offer: "trade",
      listingPriceCents: null,
      estimatedValueCents: item.estimated_value_cents,
      quantity: qty,
      variant: item.variant,
      prices,
    });
    map.set(item.id, {
      cents: resolved?.totalCents ?? null,
      source: resolved?.source ?? null,
      estimatedValueCents: item.estimated_value_cents,
      fallbackCents: fallback?.totalCents ?? null,
      fallbackSource: fallback && fallback.source !== "listing_price" ? fallback.source : null,
    });
  }
  return map;
}
