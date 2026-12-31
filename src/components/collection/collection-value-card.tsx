"use client";
/* eslint-disable @next/next/no-img-element -- Kartenbilder kommen aus Supabase Storage oder TCGdex */

import { InlineIcon } from "@/components/area-icons";
import { useFormatter, useTranslations } from "next-intl";
import { useActionState, useMemo, useState } from "react";
import { FormError } from "@/components/form-error";
import { Link } from "@/i18n/navigation";
import {
  updateListingEstimatedValue,
  type CollectionValueActionState,
} from "@/lib/actions/collection-value";
import type { BinderSummary } from "@/lib/binder-shared";
import type { CollectionEditableItem, CollectionValuation } from "@/lib/collection-value";
import { buildChartLayout, filterHistoryRange, type ChartRange } from "@/lib/collection-value-chart";
import { centsToInput } from "@/lib/marketplace";

const RANGES: readonly ChartRange[] = ["30d", "90d", "1y", "all"];

function CustomValueEditor({ items }: { items: CollectionEditableItem[] }) {
  const t = useTranslations("CollectionValue");
  const format = useFormatter();
  const [selectedId, setSelectedId] = useState<string>(items[0]?.id ?? "");
  const [state, action, pending] = useActionState<CollectionValueActionState, FormData>(
    updateListingEstimatedValue,
    {},
  );

  const active = items.find((i) => i.id === selectedId) ?? items[0] ?? null;
  if (!active) return null;

  const eur = (cents: number) => format.number(cents / 100, { style: "currency", currency: "EUR" });

  return (
    <details className="rounded-xl border border-line bg-night/50">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        <span>{t("customValueTitle")}</span>
        <span aria-hidden className="text-cream/60">▾</span>
      </summary>
      <div className="space-y-3 border-t border-line px-3 py-3 text-sm">
        <p className="text-xs text-cream/70">{t("customValueHint")}</p>
        <div>
          <label htmlFor="cv-item-select" className="mb-1 block text-xs font-semibold text-cream/75">
            {t("customValueCard")}
          </label>
          <select
            id="cv-item-select"
            value={active.id}
            onChange={(e) => setSelectedId(e.target.value)}
            className="input py-2 text-sm"
          >
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
                {item.quantity > 1 ? ` (${item.quantity}×)` : ""}
                {item.currentTotalCents === null
                  ? ` · ${t("unvaluedTag")}`
                  : ` · ${eur(item.currentTotalCents)}`}
              </option>
            ))}
          </select>
        </div>

        {active.hasActiveListingPrice && (
          <p className="rounded-lg border border-sun/40 bg-sun/10 px-2.5 py-1.5 text-xs text-sun">
            {t("activeListingPriorityHint")}
          </p>
        )}

        <form key={active.id} action={action} className="space-y-2.5">
          <input type="hidden" name="listing_id" value={active.id} />
          <div className="flex items-center gap-2">
            <label htmlFor="cv-euro-input" className="sr-only">
              {t("customValueInputLabel")}
            </label>
            <div className="flex flex-1 items-center gap-2 rounded-xl border border-line bg-night-2 px-3">
              <span className="font-bold text-brand-ink" aria-hidden>€</span>
              <input
                id="cv-euro-input"
                name="estimated_value"
                inputMode="decimal"
                defaultValue={centsToInput(active.estimatedValueCents)}
                placeholder={t("customValuePlaceholder")}
                className="min-h-11 w-full bg-transparent text-sm font-semibold outline-none placeholder:font-normal placeholder:text-cream/40"
              />
            </div>
            <button type="submit" disabled={pending} className="btn btn-primary min-h-11 shrink-0 px-4 text-sm">
              {pending ? t("saving") : t("save")}
            </button>
          </div>
          {active.estimatedValueCents !== null && (
            <p className="text-xs text-cream/60">{t("clearHint")}</p>
          )}
          <p role="status" aria-live="polite" className="min-h-4 text-xs">
            {state.ok && <span className="font-semibold text-ok">✓ {t("saved")}</span>}
          </p>
          <FormError code={state.error} />
        </form>
      </div>
    </details>
  );
}

/**
 * Kompakte, übersichtliche Sammlungswert-Karte im Reiter „Sammlung“.
 * - Standardmäßig nur für den Eigentümer sichtbar (serverseitig gefiltert).
 * - Verlaufskurve, Top-Karten und Schätzwert-Pflege erscheinen ausschließlich für den Eigentümer.
 * - Fehlende Tage im Verlauf erscheinen als echte Lücken (nie 0 €).
 */
export function CollectionValueCard({
  valuation,
  binders,
}: {
  valuation: CollectionValuation;
  binders: BinderSummary[];
}) {
  const t = useTranslations("CollectionValue");
  const format = useFormatter();
  const [range, setRange] = useState<ChartRange>("30d");
  const [pickedIndex, setPickedIndex] = useState<number | null>(null);

  const binderNames = useMemo(() => new Map(binders.map((b) => [b.id, b.name])), [binders]);
  const eur = (cents: number) => format.number(cents / 100, { style: "currency", currency: "EUR" });
  const dayLabel = (day: string) => {
    const parsed = Date.parse(`${day}T12:00:00Z`);
    return Number.isNaN(parsed) ? day : format.dateTime(new Date(parsed), { day: "2-digit", month: "2-digit" });
  };

  const rangedHistory = useMemo(
    () => (valuation.isOwner ? filterHistoryRange(valuation.history, range) : []),
    [valuation.isOwner, valuation.history, range],
  );
  const chart = useMemo(() => buildChartLayout(rangedHistory, 320, 104, 10, 12), [rangedHistory]);
  const activePoint =
    chart.points.length > 0
      ? chart.points[pickedIndex !== null && pickedIndex < chart.points.length ? pickedIndex : chart.points.length - 1]
      : null;

  return (
    <section
      aria-labelledby="collection-value-heading"
      className="card space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p id="collection-value-heading" className="text-xs font-semibold uppercase tracking-wide text-cream/65">
            {t("title")}
          </p>
          <p className="font-display text-3xl font-black leading-tight text-cream">
            {valuation.valuedCards > 0 ? `≈ ${eur(valuation.totalCents)}` : "–"}
          </p>
        </div>
        {valuation.isOwner && (
          <Link
            href="/einstellungen/privatsphaere"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-night/70 px-3 py-1 text-xs font-semibold text-cream/85 hover:border-brand/60 hover:text-cream"
          >
            <span aria-hidden>{valuation.publicEnabled ? <InlineIcon name="eye" /> : <InlineIcon name="lock" />}</span>
            <span>{valuation.publicEnabled ? t("visibilityPublic") : t("visibilityPrivate")}</span>
          </Link>
        )}
      </div>

      <p className="text-xs text-cream/70">
        {t("coverage", { valued: valuation.valuedCards, total: valuation.totalCards })}
        {valuation.unvaluedCards > 0 && ` · ${t("unvaluedCount", { count: valuation.unvaluedCards })}`}
        {valuation.lastUpdatedAt &&
          ` · ${t("asOf", { date: format.dateTime(new Date(valuation.lastUpdatedAt), { day: "2-digit", month: "2-digit" }) })}`}
      </p>

      {valuation.stalePendingCount > 0 && valuation.isOwner && (
        <p className="text-xs text-sun">{t("refreshPending", { count: valuation.stalePendingCount })}</p>
      )}

      {!valuation.isOwner && (
        <p className="text-xs text-cream/60">{t("publicScopeNote")}</p>
      )}

      {/* Echter, strikt privater Tagesverlauf (nur für Eigentümer) */}
      {valuation.isOwner && (
        <div className="space-y-2 rounded-xl border border-line bg-night/55 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-cream/70">
              {t("historyTitle")}
            </p>
            {valuation.history.length >= 2 && (
              <div className="flex gap-1" role="group" aria-label={t("historyRange")}>
                {RANGES.map((r) => (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={range === r}
                    onClick={() => {
                      setRange(r);
                      setPickedIndex(null);
                    }}
                    className={`min-h-8 rounded-full border px-2.5 text-xs font-semibold ${
                      range === r
                        ? "border-brand bg-brand/20 text-brand-ink"
                        : "border-line text-cream/70 hover:text-cream"
                    }`}
                  >
                    {t(`range_${r}`)}
                  </button>
                ))}
              </div>
            )}
          </div>

          {rangedHistory.length >= 2 ? (
            <div className="space-y-2">
              {activePoint && (
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs">
                  <span className="font-semibold text-cream">
                    {dayLabel(activePoint.day)}: {eur(activePoint.totalCents)}
                  </span>
                  <span className="text-cream/70">
                    {t("historyPointCards", { valued: activePoint.valuedCount, total: activePoint.cardCount })}
                    {chart.deltaCents !== null && chart.deltaCents !== 0 && (
                      <span className={`ml-2 font-bold ${chart.deltaCents > 0 ? "text-ok" : "text-danger"}`}>
                        {chart.deltaCents > 0 ? "↗ +" : "↘ "}
                        {eur(chart.deltaCents)}
                        {chart.deltaPct !== null ? ` (${chart.deltaPct > 0 ? "+" : ""}${chart.deltaPct} %)` : ""}
                      </span>
                    )}
                  </span>
                </div>
              )}

              <svg
                viewBox="0 0 320 104"
                role="img"
                aria-label={t("historyChartLabel")}
                className="h-28 w-full overflow-visible"
              >
                <line x1="10" y1="92" x2="310" y2="92" stroke="currentColor" strokeOpacity="0.14" strokeWidth="1" />
                {chart.segments.map((d, idx) => (
                  <path
                    key={idx}
                    d={d}
                    fill="none"
                    stroke="var(--color-brand, #ff6b4a)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}
                {chart.points.map((pt) => {
                  const selected = activePoint?.index === pt.index;
                  return (
                    <g key={pt.day}>
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={selected ? 5 : pt.basisChanged ? 4 : 3}
                        fill={pt.basisChanged ? "var(--color-sun, #ffe187)" : "var(--color-brand, #ff6b4a)"}
                        stroke="var(--color-ink, #120d17)"
                        strokeWidth={selected ? 2 : 1.2}
                        className="cursor-pointer"
                        tabIndex={0}
                        aria-label={`${dayLabel(pt.day)}: ${eur(pt.totalCents)}`}
                        onClick={() => setPickedIndex(pt.index)}
                        onFocus={() => setPickedIndex(pt.index)}
                      />
                    </g>
                  );
                })}
              </svg>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-cream/60">
                <span>{t("historyMinMax", { min: eur(chart.minCents), max: eur(chart.maxCents) })}</span>
                {activePoint?.basisChanged ? (
                  <span className="font-semibold text-sun">● {t("historyBasisChanged")}</span>
                ) : chart.deltaSuppressedReason === "basis_changed" ? (
                  <span>{t("historyNoReturnBasisChanged")}</span>
                ) : chart.deltaSuppressedReason === "valuation_gap" ? (
                  <span>{t("historyNoReturnValuationGap")}</span>
                ) : null}
              </div>
            </div>
          ) : (
            <p className="text-xs text-cream/65">
              {valuation.history.length === 1
                ? t("historyFirstDay", {
                    day: dayLabel(valuation.history[0].day),
                    value: eur(valuation.history[0].totalCents),
                  })
                : t("historyEmpty")}
            </p>
          )}
        </div>
      )}

      {/* Aufklappbare Details: Binder, Top-Karten (nur Eigentümer), eigener Schätzwert (nur Eigentümer) */}
      {(valuation.byBinder.length > 0 || valuation.topItems.length > 0 || valuation.ownerItems.length > 0) && (
        <details className="rounded-xl border border-line bg-night/40">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            <span>{t("detailsToggle")}</span>
            <span aria-hidden className="text-cream/60">▾</span>
          </summary>
          <div className="space-y-4 border-t border-line px-3 py-3">
            {valuation.byBinder.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-cream/65">{t("byBinderTitle")}</p>
                <ul className="divide-y divide-line/60 text-sm">
                  {valuation.byBinder.map((b) => (
                    <li key={b.binderId ?? "__none"} className="flex items-center justify-between gap-3 py-1.5">
                      <span className="min-w-0 truncate">
                        <InlineIcon name="folder" /> {b.binderId ? (binderNames.get(b.binderId) ?? t("noBinder")) : t("noBinder")}
                        <span className="ml-1.5 text-xs text-cream/55">({b.cardCount})</span>
                      </span>
                      <span className="shrink-0 font-bold">
                        {b.valuedCards > 0 ? eur(b.totalCents) : "–"}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {valuation.isOwner && valuation.topItems.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-cream/65">{t("topCardsTitle")}</p>
                <ul className="divide-y divide-line/60 text-sm">
                  {valuation.topItems.map((item) => (
                    <li key={item.id} className="py-1.5">
                      <Link href={`/marktplatz/${item.id}`} className="flex items-center gap-2.5 hover:text-brand-ink">
                        {item.image ? (
                          <img
                            src={item.image}
                            alt=""
                            loading="lazy"
                            width={28}
                            height={40}
                            className="h-10 w-7 shrink-0 rounded border border-tint/20 object-cover"
                          />
                        ) : (
                          <span className="h-10 w-7 shrink-0 rounded border border-tint/20 bg-night-3" aria-hidden />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">
                            {item.title}
                            {item.quantity > 1 && <span className="ml-1 text-xs text-cream/60">×{item.quantity}</span>}
                          </span>
                          <span className="block text-xs text-cream/60">{t(`source_${item.source}`)}</span>
                        </span>
                        <span className="shrink-0 font-bold">{eur(item.totalCents)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {valuation.isOwner && valuation.ownerItems.length > 0 && (
              <CustomValueEditor items={valuation.ownerItems} />
            )}
          </div>
        </details>
      )}

      <p className="text-[11px] text-cream/55">{t("disclaimer")}</p>
    </section>
  );
}
