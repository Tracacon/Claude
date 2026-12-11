"use client";
/* eslint-disable @next/next/no-img-element -- eigene Scan-Fotos (Daten-Adressen) und Kartenbilder aus der Kartendatenbank */

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { CardPriceBox } from "@/components/card-price-box";
import { pricesFor, type CardPrices } from "@/lib/card-prices-shared";
import type { ScanHit } from "@/lib/card-scan";
import { CARD_LANGUAGES, CONDITIONS } from "@/lib/marketplace";
import { HitPicker, RemovableRow } from "./scan-review";
import { QUICK_VARIANTS, type ScanItem, type ScanStack } from "./scan-types";

/** Zustand für den Cardmarket-Filter, solange niemand einen gewählt hat (häufigster Zustand gesammelter Karten) */
const DEFAULT_CONDITION = "near_mint";

/**
 * Preis-Check: gescannte Karten mit ihren Cardmarket-Preisen, ohne sie zu speichern.
 * Je Karte Variante wählen (Reverse Holo hat eigene Preise), bei unsicheren Karten die richtige antippen,
 * direkt zu Cardmarket. Auf Wunsch alle Karten doch in die Sammlung übernehmen.
 */
export function ScanPrices({
  stack,
  prices,
  onChange,
  onMore,
  onCollect,
}: {
  stack: ScanStack;
  /** Preise je Karten-Kennung: fehlt die Kennung, wird noch geladen; null = keine Preise bekannt */
  prices: Record<string, CardPrices | null>;
  onChange: (s: ScanStack) => void;
  onMore: () => void;
  onCollect: () => void;
}) {
  const t = useTranslations("PriceCheck");
  const tScan = useTranslations("ScanMode");
  const tVariant = useTranslations("Variant");
  const tCond = useTranslations("Condition");
  const tLang = useTranslations("CardLanguage");
  const locale = useLocale();
  const format = useFormatter();
  const { items } = stack;

  const hitOf = (it: ScanItem): ScanHit | null => (it.picked >= 0 ? (it.hits[it.picked] ?? null) : null);
  const nameOf = (h: ScanHit) => (locale === "de" ? h.name : (h.name_en ?? h.name));
  const eur = (v: number) => format.number(v, { style: "currency", currency: "EUR" });
  const update = (key: string, patch: Partial<ScanItem>) => onChange({ ...stack, items: items.map((it) => (it.key === key ? { ...it, ...patch } : it)) });
  const remove = (key: string) => onChange({ ...stack, items: items.filter((it) => it.key !== key) });

  const trendOf = (it: ScanItem) => {
    const h = hitOf(it);
    const p = h ? prices[h.id] : null;
    return (p && pricesFor(p, it.variant)?.set.trend) ?? null;
  };
  const total = items.reduce((sum, it) => sum + (trendOf(it) ?? 0) * it.quantity, 0);
  const recognized = items.filter((it) => hitOf(it)).length;
  const withoutPrice = items.filter((it) => {
    const h = hitOf(it);
    return h && h.id in prices && trendOf(it) === null;
  }).length;
  // Neueste Karte zuerst: die hat man gerade in der Hand
  const shown = [...items].reverse();

  return (
    <div className="mx-auto max-w-lg space-y-4 pb-44">
      <div>
        <h1 className="text-2xl font-bold">{tScan("priceTitle")}</h1>
        <p className="text-sm text-cream/70">{t("subtitle")}</p>
      </div>

      {items.length === 0 ? (
        <p className="text-cream/70">{tScan("empty")}</p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border-[3px] border-ink bg-night-2">
          {shown.map((it) => {
            const h = hitOf(it);
            const loading = !!h && !(h.id in prices);
            const p = h ? (prices[h.id] ?? null) : null;
            const trend = trendOf(it);
            const img = h?.image ?? it.thumb;
            return (
              <RemovableRow
                key={it.key}
                id={`price-${it.key}`}
                className={!h ? "bg-danger/10" : !it.sure ? "bg-sun/15" : ""}
                name={h ? nameOf(h) : tScan("unknown")}
                onRemove={() => remove(it.key)}
              >
                <div className="flex items-start gap-3 py-3 pl-3 pr-12">
                  {img ? (
                    <img src={img} alt="" className="h-24 w-[69px] shrink-0 rounded-md border-2 border-ink object-cover" />
                  ) : (
                    <span className="h-24 w-[69px] shrink-0 rounded-md border-2 border-ink bg-night" />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="truncate font-bold">{h ? nameOf(h) : tScan("unknown")}</p>
                    <p className="truncate text-sm text-cream/70">
                      {h
                        ? [h.code ?? h.set, h.number].filter(Boolean).join(" · ")
                        : tScan("unknownHint", { text: [it.reading?.name, it.reading?.number].filter(Boolean).join(" ") || "–" })}
                    </p>
                    {h && (
                      <p className="font-display text-2xl font-bold" data-testid="price-trend">
                        {loading ? <span className="text-base font-semibold text-cream/60">{t("loading")}</span> : trend !== null ? eur(trend) : <span className="text-base font-semibold text-cream/60">{t("noPrice")}</span>}
                      </p>
                    )}
                    {h && !it.sure && <p className="text-xs font-bold text-sun">{tScan("check")}</p>}
                  </div>
                </div>
                {h && (
                  <div className="space-y-2 px-3 pb-3">
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${tScan("variant")}: ${nameOf(h)}`}>
                      {QUICK_VARIANTS.map((v) => {
                        const on = (it.variant ?? "normal") === v;
                        return (
                          <button
                            key={v}
                            type="button"
                            aria-pressed={on}
                            onClick={() => update(it.key, { variant: v })}
                            className={`min-h-9 rounded-full border-2 px-3 text-xs font-bold ${on ? "border-ink bg-brand text-on-brand" : "border-line text-cream/80"}`}
                          >
                            {tVariant(v)}
                          </button>
                        );
                      })}
                    </div>
                    {/* Vorauswahl für den Cardmarket-Link: Sprache der Karte und Zustand (ohne Angabe: Near Mint) */}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label htmlFor={`price-lang-${it.key}`} className="label">{tScan("language")}</label>
                        <select id={`price-lang-${it.key}`} value={it.language ?? ""} onChange={(e) => update(it.key, { language: e.target.value || null })} className="input py-2 text-sm">
                          <option value="">–</option>
                          {CARD_LANGUAGES.map((l) => <option key={l} value={l}>{tLang(l)}</option>)}
                        </select>
                      </div>
                      <div>
                        <label htmlFor={`price-cond-${it.key}`} className="label">{tScan("condition")}</label>
                        <select id={`price-cond-${it.key}`} value={it.condition ?? DEFAULT_CONDITION} onChange={(e) => update(it.key, { condition: e.target.value })} className="input py-2 text-sm">
                          {CONDITIONS.map((c) => <option key={c} value={c}>{tCond(c)}</option>)}
                        </select>
                      </div>
                    </div>
                    {!loading && <CardPriceBox prices={p} name={nameOf(h)} variant={it.variant} language={it.language} condition={it.condition ?? DEFAULT_CONDITION} compact />}
                  </div>
                )}
                {/* Nicht sicher: mögliche Ausgaben mit Bild, ein Tippen bestätigt (der Preis passt sich an) */}
                {it.hits.length > 1 && !it.sure && (
                  <div className="px-3 pb-3">
                    <HitPicker label={tScan("whichCard")} hits={it.hits} picked={it.picked} nameOf={nameOf} onPick={(i) => update(it.key, { picked: i, sure: true })} />
                  </div>
                )}
              </RemovableRow>
            );
          })}
        </ul>
      )}

      <p className="text-xs text-cream/60">{t("note")}</p>

      {/* Feste Leiste unten: Gesamtwert, weiter scannen, in die Sammlung */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t-[3px] border-ink bg-night-2 px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3">
        <div className="mx-auto max-w-lg space-y-2">
          <div className="flex items-baseline justify-between gap-3" data-testid="price-total">
            <span className="text-sm font-semibold">{t("total", { count: recognized })}</span>
            <span className="font-display text-2xl font-bold">{eur(total)}</span>
          </div>
          {withoutPrice > 0 && <p className="text-xs text-cream/60">{t("withoutPrice", { count: withoutPrice })}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={onMore} className="btn btn-primary flex-1">{tScan("more")}</button>
            <button type="button" onClick={onCollect} disabled={recognized === 0} className="btn btn-ghost">{t("collect")}</button>
          </div>
          {items.length > 0 && (
            <button type="button" onClick={() => onChange({ ...stack, items: [] })} className="link min-h-11 w-full text-sm">
              {t("clear")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
