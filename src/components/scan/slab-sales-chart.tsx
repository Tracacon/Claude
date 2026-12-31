"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { priceLines, type SlabSale } from "@/lib/slab-market";

const W = 340;
const H = 190;
const BOX = { left: 48, right: 14, top: 14, bottom: 26 };

/** Preiskurve: jeder Punkt ist ein echter Verkauf. Antippen zeigt Preis und Tag, die Liste darunter dieselben Werte */
export function SlabSalesChart({ sales, currency, value, money, day }: { sales: SlabSale[]; currency: "EUR" | "USD"; value: (usd: number) => number; money: (usd: number) => string; day: (iso: string) => string }) {
  const t = useTranslations("Slab");
  const format = useFormatter();
  const points = [...sales].reverse();
  const [picked, setPicked] = useState(points.length - 1);
  const times = points.map((p) => Date.parse(p.date));
  const values = points.map((p) => value(p.usd));
  const [t0, t1] = [times[0], times[times.length - 1]];
  const lines = priceLines(values);
  const [v0, v1] = [lines[0], lines[lines.length - 1]];
  const x = (time: number) => BOX.left + ((time - t0) / (t1 - t0 || 1)) * (W - BOX.left - BOX.right);
  const y = (v: number) => H - BOX.bottom - ((v - v0) / (v1 - v0)) * (H - BOX.top - BOX.bottom);
  const i = Math.min(picked, points.length - 1);
  const short = (time: number) => format.dateTime(new Date(time), { day: "numeric", month: "short", year: t1 - t0 > 300 * 86400000 ? "2-digit" : undefined, timeZone: "Europe/Berlin" });

  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const py = ((e.clientY - r.top) / r.height) * H;
    // Am selben Tag liegen Punkte übereinander, dann zählt auch die Höhe
    const far = points.map((_, k) => Math.abs(x(times[k]) - px) + Math.abs(y(values[k]) - py) * 0.3);
    setPicked(far.indexOf(Math.min(...far)));
  };

  return (
    <figure className="space-y-1" data-testid="slab-sales-chart">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-bold">{t("chartTitle", { currency })}</span>
        <span className="text-sm" aria-live="polite" data-testid="slab-sales-picked">{day(points[i].date)}: <strong>{money(points[i].usd)}</strong></span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`} className="w-full touch-pan-y select-none rounded-md" role="group" tabIndex={0} aria-label={t("chartLabel", { count: points.length })}
        onPointerDown={pick} onPointerMove={(e) => { if (e.pointerType === "mouse" || e.buttons) pick(e); }}
        onKeyDown={(e) => {
          const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
          if (!step) return;
          e.preventDefault();
          setPicked(Math.max(0, Math.min(points.length - 1, i + step)));
        }}
      >
        {lines.map((v) => (
          <g key={v}>
            <line x1={BOX.left} x2={W - BOX.right} y1={y(v)} y2={y(v)} stroke="var(--color-line)" strokeWidth={1} />
            <text x={BOX.left - 6} y={y(v) + 4} textAnchor="end" fontSize={12} fill="var(--color-cream)" opacity={0.75}>{format.number(v, { maximumFractionDigits: v1 < 10 ? 2 : 0 })}</text>
          </g>
        ))}
        <text x={BOX.left} y={H - 6} fontSize={12} fill="var(--color-cream)" opacity={0.75}>{short(t0)}</text>
        {short(t0) !== short(t1) && <text x={W - BOX.right} y={H - 6} textAnchor="end" fontSize={12} fill="var(--color-cream)" opacity={0.75}>{short(t1)}</text>}
        <line x1={x(times[i])} x2={x(times[i])} y1={BOX.top} y2={H - BOX.bottom} stroke="var(--color-cream)" strokeWidth={1} opacity={0.4} />
        <polyline points={points.map((_, k) => `${x(times[k])},${y(values[k])}`).join(" ")} fill="none" stroke="var(--color-brand-ink)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {points.map((_, k) => <circle key={k} cx={x(times[k])} cy={y(values[k])} r={4} fill="var(--color-brand-ink)" stroke="var(--color-night-2)" strokeWidth={2} />)}
        <circle cx={x(times[i])} cy={y(values[i])} r={7} fill="var(--color-sun)" stroke="var(--color-ink)" strokeWidth={2} />
      </svg>
    </figure>
  );
}
