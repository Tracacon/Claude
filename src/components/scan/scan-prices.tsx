"use client";
/* eslint-disable @next/next/no-img-element -- eigene Scan-Fotos (Daten-Adressen) und Kartenbilder aus der Kartendatenbank */

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { CardPriceBox } from "@/components/card-price-box";
import type { CardPrices } from "@/lib/card-prices-shared";
import type { ScanHit } from "@/lib/card-scan";
import { CARD_LANGUAGES, CONDITIONS } from "@/lib/marketplace";
import { HitPicker } from "./scan-review";
import type { ScanItem, ScanStack } from "./scan-types";

/** Varianten, die man vor dem Preis wählt (Reverse Holo hat eigene Preise, 1. Edition einen eigenen Cardmarket-Filter) */
export const PRICE_VARIANTS = ["normal", "holo", "reverse_holo", "first_edition"] as const;

/**
 * Preis-Check für genau eine Karte: erst die Angaben, die den Preis bestimmen (Variante, Zustand, Sprache),
 * dann der Preis und der passend gefilterte Link zu Cardmarket. Gespeichert wird nichts, außer man
 * übernimmt die Karte in die Sammlung.
 */
export function ScanPriceCheck({
  stack,
  prices,
  onChange,
  onNext,
  onCollect,
}: {
  stack: ScanStack;
  /** Preise je Karten-Kennung: fehlt die Kennung, wird noch geladen; null = keine Preise bekannt */
  prices: Record<string, CardPrices | null>;
  onChange: (s: ScanStack) => void;
  onNext: () => void;
  onCollect: () => void;
}) {
  const t = useTranslations("PriceCheck");
  const tScan = useTranslations("ScanMode");
  const tVariant = useTranslations("Variant");
  const tCond = useTranslations("Condition");
  const tLang = useTranslations("CardLanguage");
  const locale = useLocale();
  const it: ScanItem | undefined = stack.items.at(-1);
  // Preis erst zeigen, wenn die Angaben bestätigt sind; Änderungen danach passen Preis und Link gleich an
  const [shown, setShown] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);
  // Nach „Preis anzeigen“ den Preis ins Bild holen (er steht unter den Angaben)
  useEffect(() => {
    if (shown) resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [shown]);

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
  const ready = !!h && !!it.variant && !!it.condition;
  const loading = !!h && !(h.id in prices);
  const img = h?.image ?? it.thumb;
  const chip = (on: boolean) => `min-h-11 rounded-full border-2 px-3.5 text-sm font-bold ${on ? "border-ink bg-brand text-on-brand" : "border-line text-cream/80"}`;

  return (
    <div className="mx-auto max-w-lg space-y-4 pb-40">
      <h1 className="text-2xl font-bold">{tScan("priceTitle")}</h1>

      <section className="card space-y-3" aria-label={h ? nameOf(h) : tScan("unknown")}>
        <div className="flex items-start gap-3">
          {img ? (
            <img src={img} alt="" className="h-32 w-[92px] shrink-0 rounded-md border-2 border-ink object-cover" />
          ) : (
            <span className="h-32 w-[92px] shrink-0 rounded-md border-2 border-ink bg-night" />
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
      </section>

      {h && (
        <section className="card space-y-4" aria-label={t("detailsTitle")}>
          <div role="group" aria-labelledby="price-variant-label">
            <p id="price-variant-label" className="label">{tScan("variant")}</p>
            <div className="flex flex-wrap gap-1.5">
              {PRICE_VARIANTS.map((v) => (
                <button key={v} type="button" aria-pressed={it.variant === v} onClick={() => update({ variant: v })} className={chip(it.variant === v)}>
                  {tVariant(v)}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="price-condition" className="label">{tScan("condition")}</label>
              <select id="price-condition" value={it.condition ?? ""} onChange={(e) => update({ condition: e.target.value || null })} className="input py-2 text-sm">
                <option value="">{tScan("choose")}</option>
                {CONDITIONS.map((c) => <option key={c} value={c}>{tCond(c)}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="price-language" className="label">{tScan("language")}</label>
              <select id="price-language" value={it.language ?? ""} onChange={(e) => update({ language: e.target.value || null })} className="input py-2 text-sm">
                <option value="">–</option>
                {CARD_LANGUAGES.map((l) => <option key={l} value={l}>{tLang(l)}</option>)}
              </select>
            </div>
          </div>
          <p className="text-xs text-cream/60">{t("languageHint")}</p>
          {!shown && (
            <button type="button" onClick={() => setShown(true)} disabled={!ready} className="btn btn-primary w-full">
              {ready ? t("show") : t("needDetails")}
            </button>
          )}
        </section>
      )}

      <div ref={resultRef} className="scroll-mt-20">
      {h && shown && ready && (
        loading ? (
          <p className="card text-cream/70" role="status">{t("loading")}</p>
        ) : (
          <div className="space-y-2" data-testid="price-result">
            <CardPriceBox prices={prices[h.id] ?? null} name={h.name_en ?? h.name} variant={it.variant} language={it.language} condition={it.condition} />
            {!prices[h.id] && <p className="text-sm text-cream/70">{t("noPrice")}</p>}
            <p className="text-xs text-cream/60">{t("priceScope")}</p>
          </div>
        )
      )}
      </div>

      {/* Feste Leiste unten: nächste Karte oder in die Sammlung */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t-[3px] border-ink bg-night-2 px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3">
        <div className="mx-auto flex max-w-lg gap-2">
          <button type="button" onClick={onNext} className="btn btn-primary flex-1">{t("next")}</button>
          <button type="button" onClick={onCollect} disabled={!h} className="btn btn-ghost">{t("collect")}</button>
        </div>
      </div>
    </div>
  );
}
