"use client";

import { useTranslations } from "next-intl";
import { summarizeTiming } from "./scan-timing";
import type { ScanItem } from "./scan-types";

/** Sekunden mit einer Nachkommastelle, z. B. „1,4 s“ */
const secs = (ms: number, locale: string) => `${(ms / 1000).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;

/**
 * Tempo-Messung des Scan-Modus (der Scanner ist nur für Team und Admins): Wo geht pro Karte die Zeit hin?
 * Aufklappbar unter der Kartenliste, damit sie beim normalen Prüfen nicht stört.
 */
export function ScanSpeed({ items, locale }: { items: ScanItem[]; locale: string }) {
  const t = useTranslations("ScanSpeed");
  const s = summarizeTiming(items);
  if (!s) return null;
  const rows: [string, number | null][] = [
    [t("shot"), s.shot],
    [t("wait"), s.wait],
    [t("upload"), s.upload],
    [t("claim"), s.claim],
    [t("image"), s.image],
    [t("reading"), s.reading],
    [t("info"), s.info],
  ];
  return (
    <details className="card text-sm" data-testid="scan-speed">
      <summary className="cursor-pointer font-semibold">
        {t("summary", { avg: secs(s.result, locale), max: secs(s.slowest, locale), count: s.count })}
      </summary>
      <p className="mt-2 text-cream/70">{t("hint")}</p>
      <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
        {rows.map(([label, ms]) => (
          <div key={label} className="contents">
            <dt>{label}</dt>
            <dd className="text-right font-semibold tabular-nums">{ms === null ? "–" : secs(ms, locale)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-cream/70">{t("aiShare", { count: s.withReading, total: s.count })}</p>
    </details>
  );
}
