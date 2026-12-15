import { useFormatter, useLocale, useTranslations } from "next-intl";
import { isLowOutlier, pricesFor, referencePrice, trendVs30, type CardPrices } from "@/lib/card-prices-shared";
import { cardmarketFilter, cardmarketGameForTcg, cardmarketProductUrl, cardmarketSearchUrl } from "@/lib/cardmarket";

const ExternalIcon = () => (
  <svg viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  </svg>
);

/** Link zur Karte bei Cardmarket: direkt über die Produktnummer (mit Filtern), sonst ehrliche Suche ohne erfundene Filter */
export function cardmarketHref(
  prices: CardPrices | null,
  name: string | null,
  locale: string,
  filter: { language?: string | null; variant?: string | null; condition?: string | null; tcg?: string | null; number?: string | null } = {},
) {
  const game = cardmarketGameForTcg(filter.tcg ?? "pokemon") ?? "Pokemon";
  if (prices?.idProduct) {
    return cardmarketFilter(cardmarketProductUrl(prices.idProduct, locale, game), {
      language: filter.language,
      variant: filter.variant,
      condition: filter.condition,
    });
  }
  const cleanName = name?.trim() || "";
  const cleanNumber = filter.number?.trim() || "";
  const term = cleanName && cleanNumber && !cleanName.includes(cleanNumber) ? `${cleanName} ${cleanNumber}` : (cleanName || cleanNumber);
  return term ? cardmarketSearchUrl(term, locale, game) : null;
}

/**
 * Preise einer Karte bei Cardmarket. „full“: Kasten auf der Inseratseite, „compact“: eine Zeile im Scanner.
 * Ohne Preise bleibt nur der Link zu Cardmarket.
 */
export function CardPriceBox({
  prices,
  name,
  variant,
  language,
  condition,
  tcg,
  number,
  compact = false,
}: {
  prices: CardPrices | null;
  /** Kartenname für die Suche, falls die Produktnummer fehlt */
  name: string | null;
  variant?: string | null;
  /** Sprache der Karte: Cardmarket zeigt dann nur Angebote in dieser Sprache */
  language?: string | null;
  /** Zustand der Karte: Cardmarket zeigt dann nur Angebote in diesem oder besserem Zustand */
  condition?: string | null;
  /** Spiel für den Suchlink (Standard: Pokémon) */
  tcg?: string | null;
  /** Kartennummer für genauere Suche, falls keine Produktnummer vorliegt */
  number?: string | null;
  compact?: boolean;
}) {
  const t = useTranslations("Prices");
  const format = useFormatter();
  const locale = useLocale();
  const href = cardmarketHref(prices, name, locale, { language, variant, condition, tcg, number });
  const picked = prices ? pricesFor(prices, variant) : null;
  const ref = picked ? referencePrice(picked.set) : null;
  const outlier = picked ? isLowOutlier(picked.set) : false;
  const eur = (v: number | null) => (v === null ? "–" : format.number(v, { style: "currency", currency: "EUR" }));

  const link = href && (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={
        compact
          ? "link inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold"
          : "btn btn-primary w-full"
      }
    >
      {prices?.idProduct ? t("open") : t("search")}
      <ExternalIcon />
    </a>
  );

  if (compact) {
    return (
      <div className="space-y-0.5">
        {picked && (
          <p className="flex flex-wrap gap-x-3 text-sm">
            {ref !== null && <span>{t("shortReference")} <b>{eur(ref.price)}</b></span>}
            {picked.set.low !== null && <span className="text-cream/70">{t("shortLow", { price: eur(picked.set.low) })}</span>}
            {picked.set.avg30 !== null && <span>{t("shortAvg30")} <b>{eur(picked.set.avg30)}</b></span>}
          </p>
        )}
        {link}
      </div>
    );
  }

  if (!picked) return link ? <div>{link}</div> : null;
  const { set, reverse } = picked;
  const diff = trendVs30(set);
  return (
    <section className="card space-y-3" aria-labelledby="card-prices-title">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <h2 id="card-prices-title" className="font-display text-xl font-bold uppercase">{t("title")}</h2>
          {reverse && <p className="text-sm font-semibold text-cream/70">{t("reverse")}</p>}
        </div>
        {prices?.updated && (
          <span className="shrink-0 text-xs text-cream/60">
            {t("asOf", { date: format.dateTime(new Date(prices.updated), { day: "2-digit", month: "2-digit" }) })}
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl border-2 border-ink bg-brand/15 p-2.5">
          <p className="text-sm font-semibold">{t("reference")}</p>
          <p className="font-display text-2xl font-bold">{eur(ref?.price ?? null)}</p>
          {ref && <p className="text-xs text-cream/70">{t(ref.basis)}</p>}
          {diff !== null && diff !== 0 && (
            <p className={`text-xs font-bold ${diff < 0 ? "text-danger" : "text-ok"}`}>
              {diff < 0 ? "↘ " : "↗ "}
              {diff < 0 ? t("below", { pct: -diff }) : t("above", { pct: diff })}
            </p>
          )}
        </div>
        <div className="rounded-xl border-2 border-ink p-2.5">
          <p className="text-sm font-semibold">{t("low")}</p>
          <p className="font-display text-2xl font-bold">{set.low === null ? "–" : t("lowFrom", { price: eur(set.low) })}</p>
          <p className="text-xs text-cream/60">{t("anyCondition")}</p>
          {outlier && <p className="mt-1 text-xs font-semibold text-sun">{t("lowOutlier")}</p>}
        </div>
      </div>
      <div className="text-sm">
        <p className="pb-1 text-xs font-bold">{t("average")}</p>
        <dl>
        {(["avg1", "avg7", "avg30"] as const).map((k) => (
          <div key={k} className="flex justify-between border-t border-line py-1.5">
            <dt>{t(k)}</dt>
            <dd className="font-bold">{eur(set[k])}</dd>
          </div>
        ))}
        </dl>
      </div>
      {link}
      <p className="text-xs text-cream/60">{t("note")}</p>
    </section>
  );
}
