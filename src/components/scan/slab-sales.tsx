"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type { Slab } from "@/lib/slab";
import { SlabSalesChart } from "./slab-sales-chart";
import type { SlabLookup } from "@/lib/slab-lookup";
import { hasMarket, marketFits, MARKET_COMPANIES, middlePrice, type SalesProblem, type SlabMarketAnswer } from "@/lib/slab-market";

type Key = Pick<Slab, "company" | "cert">;

/** Schon geladene Nummern: Jede Abfrage zählt vom Kontingent, daher je Besuch nur einmal */
type Loaded = { sales: SlabMarketAnswer | null; problem?: SalesProblem };
const loaded = new Map<string, Promise<Loaded>>();
const keyOf = (s: Key) => `${s.company}-${s.cert}`;
const address = (s: Key, extra = "") => `/api/slab?${new URLSearchParams({ firma: s.company, nummer: s.cert ?? "" })}${extra}`;
const get = async <T,>(url: string): Promise<T | null> => {
  const res = await fetch(url, { cache: "no-store" });
  return res.ok ? ((await res.json()) as T | null) : null;
};

/** QR-Code gelesen: Karte und Note zur Nummer holen. Bringt die Antwort die Verkäufe schon mit, werden sie gemerkt */
export async function lookUpCert(slab: Key): Promise<SlabLookup | null> {
  const r = await get<SlabLookup>(address(slab, "&karte=1"));
  if (r?.sales) loaded.set(keyOf(slab), Promise.resolve({ sales: r.sales }));
  return r;
}

function loadSales(slab: Key) {
  const key = keyOf(slab);
  let p = loaded.get(key);
  if (!p) {
    p = get<Loaded>(address(slab)).then((r) => r ?? { sales: null }).catch(() => ({ sales: null }));
    loaded.set(key, p);
    // Nicht geklappt: beim nächsten Mal wieder versuchen
    void p.then((r) => r.sales ?? loaded.delete(key));
  }
  return p;
}

/** Pfeil an aufklappbaren Zeilen, dreht sich beim Öffnen (das details-Element braucht die Klasse group) */
export const Arrow = () => (
  <svg viewBox="0 0 24 24" className="size-5 shrink-0 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
);

export type SalesState = "none" | "nocert" | "nocompany" | "loading" | "missing" | "other" | "ready";

/** Verkäufe und POP-Zahl zur Nummer des Slabs. „nocert“: Nummer fehlt, „nocompany“: Firma ohne Verkaufsdaten, „missing“: keine Antwort, „other“: Nummer gehört zu einer anderen Karte oder Note */
export function useSlabSales(slab: Slab, number: string | null, enabled: boolean): { state: SalesState; answer: SlabMarketAnswer | null; problem?: SalesProblem } {
  const { company, cert } = slab;
  const key = keyOf(slab);
  const on = enabled && hasMarket({ company, cert });
  const [got, setGot] = useState<(Loaded & { key: string }) | null>(null);
  useEffect(() => {
    if (!on) return;
    let gone = false;
    void loadSales({ company, cert }).then((r) => { if (!gone) setGot({ key, ...r }); });
    return () => { gone = true; };
  }, [company, cert, key, on]);
  if (!enabled) return { state: "none", answer: null };
  if (!on) return { state: MARKET_COMPANIES.includes(company) ? "nocert" : "nocompany", answer: null };
  if (got?.key !== key) return { state: "loading", answer: null };
  if (!got.sales) return { state: "missing", answer: null, problem: got.problem };
  return { state: marketFits(slab, number, got.sales.market) ? "ready" : "other", answer: got.sales };
}

/** Letzte Verkäufe derselben Karte in derselben Note: letzter und mittlerer Preis, Kurve, Liste zum Aufklappen */
export function SlabSales({ company, state, answer, problem }: { company: string; state: SalesState; answer: SlabMarketAnswer | null; problem?: SalesProblem }) {
  const t = useTranslations("Slab");
  const format = useFormatter();
  if (state === "none") return null;
  if (state === "loading") return <p role="status" className="font-semibold" data-testid="slab-sales-loading">{t("salesLoading")}</p>;
  if (state === "nocert") return <p data-testid="slab-sales-nocert">{t("salesNoCert")}</p>;
  if (state === "nocompany") return <p data-testid="slab-sales-nocompany">{t("salesNoCompany", { company })}</p>;
  if (!answer) {
    return (
      <div role="status" className="space-y-2" data-testid="slab-sales-missing">
        <p>{t("salesMissing")}</p>
        {problem && <p className="rounded-xl border-2 border-ink bg-sun px-3 py-2 text-sm font-semibold text-ink" data-testid="slab-sales-problem">{t("problemAdmin")} {t(`problem_${problem.why}`)}{problem.detail && ` (${problem.detail})`}</p>}
      </div>
    );
  }
  const { market, usdPerEur } = answer;
  if (state === "other") return <p role="status" className="font-semibold" data-testid="slab-sales-other">{t("salesOther", { card: market.title })}</p>;

  const dollar = (usd: number) => format.number(usd, { style: "currency", currency: "USD", maximumFractionDigits: usd >= 100 ? 0 : 2 });
  const euro = (usd: number) => format.number(usd / usdPerEur!, { style: "currency", currency: "EUR", maximumFractionDigits: usd >= 100 ? 0 : 2 });
  const price = (usd: number) => (usdPerEur ? t("about", { price: euro(usd) }) : dollar(usd));
  const day = (iso: string) => format.dateTime(new Date(iso), { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin" });
  const middle = middlePrice(market.sales);
  const last = market.sales[0];
  if (!last) return <p data-testid="slab-sales">{t(market.salesKnown ? "salesNone" : "salesDown")}</p>;
  const tile = "rounded-xl border-2 border-ink px-3 py-2";
  return (
    <div className="space-y-3" data-testid="slab-sales">
      <dl className={`grid gap-2 ${middle ? "grid-cols-2" : ""}`}>
        <div className={`${tile} bg-brand/20`}>
          <dt className="text-sm">{t("lastSale", { date: day(last.date) })}</dt>
          <dd className="font-display text-2xl font-extrabold">{price(last.usd)}</dd>
        </div>
        {middle && (
          <div className={tile}>
            <dt className="text-sm">{t("middle", { count: market.sales.length })}</dt>
            <dd className="font-display text-2xl font-extrabold">{price(middle)}</dd>
          </div>
        )}
      </dl>
      {market.sales.length >= 3 && <SlabSalesChart key={last.date + market.title} currency={usdPerEur ? "EUR" : "USD"} sales={market.sales} value={(usd) => (usdPerEur ? usd / usdPerEur : usd)} money={price} day={day} />}
      {market.sales.length < 3 && <p className="text-sm" data-testid="slab-sales-few">{t("salesFew")}</p>}
      <details className="group border-y border-line">
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold"><span className="flex-1">{t("salesAll", { count: market.sales.length })}</span><Arrow /></summary>
        <ul className="divide-y divide-line">
          {market.sales.map((s, i) => (
            <li key={i} className="flex min-h-11 items-center justify-between gap-3 py-1.5">
              <span className="text-sm">{day(s.date)}{s.place && <> · {s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer" className="link inline-block py-2">{s.place}</a> : s.place}</>}</span>
              <span className="text-right font-bold">{price(s.usd)}{usdPerEur && <span className="ml-1 text-sm font-normal text-cream/70">{dollar(s.usd)}</span>}</span>
            </li>
          ))}
        </ul>
        <p className="pb-3 pt-1 text-sm text-cream/70">{t("salesFor", { card: market.title })} {t(usdPerEur ? "salesHint" : "salesHintDollar")}</p>
      </details>
    </div>
  );
}
