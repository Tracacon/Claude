"use client";
/* eslint-disable @next/next/no-img-element -- eigene Scan-Fotos (Daten-Adressen) und Kartenbilder aus der Kartendatenbank */

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { CardPriceBox } from "@/components/card-price-box";
import { hasPriceSource, isOnePieceId } from "@/lib/card-game-pick";
import { cardmarketLookupUrl } from "@/lib/cardmarket";
import { priceScope, referencePrice, type CardPrices } from "@/lib/card-prices-shared";
import type { ScanHit } from "@/lib/card-scan";
import { CARD_LANGUAGES, CONDITIONS, MAX_QUANTITY } from "@/lib/marketplace";
import { HitPicker } from "./scan-review";
import { ScanSlab } from "./scan-slab";
import type { ScanItem, ScanStack } from "./scan-types";

/** Varianten, die man beim Preis wählt (Reverse Holo hat eigene Preise, 1. Edition einen eigenen Cardmarket-Filter) */
export const PRICE_VARIANTS = ["normal", "holo", "reverse_holo", "first_edition"] as const;
/** One Piece: normale Karte oder Parallel-Karte (Alternate Art, bei Cardmarket „V.2“) */
export const ONEPIECE_VARIANTS = ["normal", "alt_art"] as const;

/**
 * Preis-Check für genau eine Karte: sofort der Preis mit Hinweis, für welche Ausgabe er gilt, und der Link zu
 * Cardmarket. Variante, Zustand und Sprache passen beides gleich an. Gespeichert wird nichts, außer man
 * übernimmt die Karte in die Sammlung.
 */
export function ScanPriceCheck({
  stack,
  prices,
  guest = false,
  messe = false,
  onChange,
  onNext,
  onCollect,
  onShare,
}: {
  stack: ScanStack;
  guest?: boolean;
  messe?: boolean;
  /** Preise je Karten-Kennung: fehlt die Kennung, wird noch geladen; null = keine Preise bekannt */
  prices: Record<string, CardPrices | null>;
  onChange: (s: ScanStack) => void;
  onNext: () => void;
  onCollect: () => void;
  onShare?: () => void;
}) {
  const t = useTranslations("PriceCheck");
  const tFeed=useTranslations("Feed");
  const tScan = useTranslations("ScanMode");
  const tVariant = useTranslations("Variant");
  const tCond = useTranslations("Condition");
  const tLang = useTranslations("CardLanguage");
  const tQty = useTranslations("Labels");
  const locale = useLocale();
  const it: ScanItem | undefined = stack.items.at(-1);
  const format = useFormatter();

  if (!it) {
    return (
      <div className="mx-auto max-w-lg space-y-4">
        <h1 className="text-2xl font-bold">{tScan("priceTitle")}</h1>
        <p className="text-cream/70">{tScan("empty")}</p>
        <button type="button" onClick={onNext} className="btn btn-primary w-full">{t("next")}</button>
      </div>
    );
  }

  const h: ScanHit | null = it.picked >= 0 ? (it.hits[it.picked] ?? null) : null;
  const nameOf = (x: ScanHit) => (locale === "de" ? x.name : (x.name_en ?? x.name));
  const update = (patch: Partial<ScanItem>) => onChange({ ...stack, items: stack.items.map((x) => (x.key === it.key ? { ...x, ...patch } : x)) });
  if (it.slab) return <ScanSlab item={it} slab={it.slab} prices={h ? (prices[h.id] ?? null) : null} guest={guest} messe={messe} onChange={update} onNext={onNext} onShare={onShare} />;
  // One Piece und japanische Karten aus der offiziellen Liste: kein Preis in der App, nur der gefilterte Link zu Cardmarket
  const onepiece = !!h && isOnePieceId(h.id);
  const linkOnly = !!h && !hasPriceSource(h.id);
  const variants: readonly string[] = onepiece ? ONEPIECE_VARIANTS : PRICE_VARIANTS;
  const loading = !!h && !linkOnly && !(h.id in prices);
  const cardPrices = h ? (prices[h.id] ?? null) : null;
  // Für welche Ausgabe gilt der Preis? Ohne Auswahl zusätzlich der Preis für Reverse Holo, damit niemand falsch rechnet
  const scope = cardPrices ? priceScope(cardPrices, it.variant) : null;
  const reversePrice = !it.variant && cardPrices?.reverse ? (referencePrice(cardPrices.reverse)?.price ?? null) : null;
  const lookup = h && linkOnly
    ? cardmarketLookupUrl({ name: h.name, name_en: h.name_en, number: h.number, onepiece }, locale, { language: it.language, variant: it.variant, condition: it.condition })
    : null;
  const img = h?.image ?? it.thumb;
  const offerQuery = h ? new URLSearchParams({
    hand:"1",scan:"1",karte:h.id,name:nameOf(h),code:h.code??"",nummer:h.number??"",
    spiel:onepiece?"one_piece":"pokemon",sprache:it.language??"",zustand:it.condition??"",variante:it.variant??"",anzahl:String(it.quantity)
  }).toString() : "";
  const chip = (on: boolean) => `min-h-11 rounded-full border-2 px-3.5 text-sm font-bold ${on ? "border-ink bg-brand text-on-brand" : "border-line text-cream/80"}`;

  return (
    <div className="mx-auto max-w-lg space-y-4 pb-64">
      <h1 className="text-2xl font-bold">{tScan("priceTitle")}</h1>

      <section className="card space-y-3" aria-label={h ? nameOf(h) : tScan("unknown")}>
        <div className="flex items-start gap-3">
          {img ? (
            <img src={img} alt="" className="h-24 w-[69px] shrink-0 rounded-md border-2 border-ink object-cover" />
          ) : (
            <span className="h-24 w-[69px] shrink-0 rounded-md border-2 border-ink bg-night" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-lg font-bold">{h ? nameOf(h) : tScan("unknown")}</p>
            {h && <p className="text-sm text-cream/70">{[h.set, h.number].filter(Boolean).join(" · ")}</p>}
            {h && !it.sure && <p className="mt-1 text-sm font-bold text-sun">{tScan("check")}</p>}
          </div>
        </div>
        {/* Nicht sicher: mögliche Ausgaben mit Bild, ein Tippen bestätigt */}
        {it.hits.length > 1 && !it.sure && (
          <HitPicker label={tScan("whichCard")} hits={it.hits} picked={it.picked} nameOf={nameOf} onPick={(i) => update({ picked: i, sure: true })} />
        )}
        {/* Variante direkt bei der Karte: Preis darunter passt sich ohne Scrollen an */}
        {h && (
          <div role="group" aria-labelledby="price-variant-label">
            <p id="price-variant-label" className="label">{guest ? t("guestVariant") : tScan("variant")}</p>
            {guest && <p className="text-xs text-cream/70">{onepiece ? t("guestVariantOnePiece") : t("guestVariantPokemon")}</p>}
            <div className="flex flex-wrap gap-1.5">
              {variants.map((v) => (
                <button key={v} type="button" aria-pressed={it.variant === v} onClick={() => update({ variant: it.variant === v ? null : v })} className={chip(it.variant === v)}>
                  {tVariant(v)}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Der Preis steht sofort da; darunter lässt sich alles mit einem Tipp anpassen */}
      {h && (
        lookup ? (
          <div className="space-y-2" data-testid="price-result">
            <a href={lookup} target="_blank" rel="noopener noreferrer" className="btn btn-primary w-full">{t("openCardmarket")}</a>
            <p className="text-sm text-cream/70">{onepiece ? t("linkOnlyOnePiece") : t("linkOnlyJapan")}</p>
          </div>
        ) : loading ? (
          <div className="card space-y-3" role="status">
            <span aria-hidden className="shimmer block h-4 w-1/2 rounded-md" />
            <span aria-hidden className="shimmer block h-8 w-2/5 rounded-md" />
            <span aria-hidden className="shimmer block h-4 w-4/5 rounded-md" />
            <p className="text-sm text-cream/70">{t("loading")}</p>
          </div>
        ) : (
          <div className="reveal space-y-2" data-testid="price-result">
            {scope && <p className="rounded-xl border-2 border-line p-3 text-sm font-semibold" data-testid="price-scope">{t(`scope.${scope}`)}{reversePrice !== null && ` ${t("scope.reversePrice", { price: format.number(reversePrice, { style: "currency", currency: "EUR" }) })}`}</p>}
            <CardPriceBox prices={cardPrices} name={h.name_en ?? h.name} number={h.number} variant={it.variant} language={it.language} condition={it.condition} />
            {!cardPrices && <p className="text-sm text-cream/70">{t("noPrice")}</p>}
          </div>
        )
      )}

      {h && (
        <section className="card space-y-4" aria-label={t("detailsTitle")}>
          <div role="group" aria-labelledby="price-condition-label">
            <p id="price-condition-label" className="label">{tScan("condition")}</p>
            <div className="flex flex-wrap gap-1.5">
              {CONDITIONS.map((c) => (
                <button key={c} type="button" aria-pressed={it.condition === c} onClick={() => update({ condition: it.condition === c ? null : c })} className={chip(it.condition === c)}>
                  {tCond(c)}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="price-language" className="label">{tScan("language")}</label>
            <select id="price-language" value={it.language ?? ""} onChange={(e) => update({ language: e.target.value || null })} className="input py-2 text-sm">
              <option value="">–</option>
              {CARD_LANGUAGES.map((l) => <option key={l} value={l}>{tLang(l)}</option>)}
            </select>
            <p className="mt-1 text-xs text-cream/60">{t("languageHint")}</p>
          </div>
          {!linkOnly && <p className="text-xs text-cream/60">{t("priceScope")}</p>}
        </section>
      )}

      {/* Feste Leiste unten: nächste Karte oder in die Sammlung */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t-[3px] border-ink bg-night-2 px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3">
        {h && !onepiece && !guest && (
          <div className="mx-auto mb-2 flex max-w-lg items-center justify-between gap-2" role="group" aria-labelledby="price-quantity-label">
            <span id="price-quantity-label" className="text-sm font-bold">{tScan("quantity")}</span>
            <div className="flex items-center gap-1">
              <button type="button" className="btn-ghost size-11 p-0" aria-label={tQty("less")} disabled={it.quantity <= 1} onClick={() => update({ quantity: it.quantity - 1 })}>−</button>
              <output className="min-w-8 text-center font-bold tabular-nums">{it.quantity}</output>
              <button type="button" className="btn-ghost size-11 p-0" aria-label={tQty("more")} disabled={it.quantity >= MAX_QUANTITY} onClick={() => update({ quantity: it.quantity + 1 })}>+</button>
            </div>
          </div>
        )}
        {h && onShare && <div className="mx-auto mb-2 grid max-w-lg grid-cols-2 gap-2">
          <button type="button" className="btn-ghost min-h-11 text-sm" onClick={onShare}>{tFeed("cardPostShow")}</button>
          <Link href={`/marktplatz/neu?${offerQuery}`} className="btn-ghost min-h-11 text-center text-sm">{tFeed("cardPostOffer")}</Link>
        </div>}
        <div className="mx-auto flex max-w-lg gap-2">
          <button type="button" onClick={onNext} className="btn btn-primary flex-1">{t("next")}</button>
          {/* Die Sammlung kennt bisher nur Pokémon-Karten */}
          {!onepiece && !messe && <button type="button" onClick={onCollect} disabled={!h} className="btn btn-ghost">{t(guest ? "guestCollect" : "collect")}</button>}
        </div>
      </div>
    </div>
  );
}
