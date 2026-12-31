"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type { Slab } from "@/lib/slab";
import { SlabSalesChart } from "./slab-sales-chart";
import type { SlabLookup } from "@/lib/slab-lookup";
import { hasMarket, marketFits, middlePrice, type SlabMarketAnswer } from "@/lib/slab-market";

type Key = Pick<Slab, "company" | "cert">;

/** Schon geladene Nummern: Jede Abfrage zählt vom Kontingent, daher je Besuch nur einmal */
const loaded = new Map<string, Promise<SlabMarketAnswer | null>>();
const keyOf = (s: Key) => `${s.company}-${s.cert}`;
const address = (s: Key, extra = "") => `/api/slab?${new URLSearchParams({ firma: s.company, nummer: s.cert ?? "" })}${extra}`;
const get = async <T,>(url: string): Promise<T | null> => {
  const res = await fetch(url, { cache: "no-store" });
  return res.ok ? ((await res.json()) as T | null) : null;
};

/** QR-Code gelesen: Karte und Note zur Nummer holen. Bringt die Antwort die Verkäufe schon mit, werden sie gemerkt */
export async function lookUpCert(slab: Key): Promise<SlabLookup | null> {
  const r = await get<SlabLookup>(address(slab, "&karte=1"));
  if (r?.sales) loaded.set(keyOf(slab), Promise.resolve(r.sales));
  return r;
}

function loadSales(slab: Key) {
  const key = keyOf(slab);
  let p = loaded.get(key);
  if (!p) {
    p = get<{ sales: SlabMarketAnswer | null }>(address(slab)).then((r) => r?.sales ?? null).catch(() => null);
    loaded.set(key, p);
    // Nicht geklappt: beim nächsten Mal wieder versuchen
    void p.then((r) => r ?? loaded.delete(key));
  }
  return p;
}

/** So viele Verkäufe stehen sofort in der Liste, der Rest auf Wunsch */
const FIRST = 4;

/** Letzte Verkäufe derselben Karte in derselben Note, direkt in der App. Ohne Antwort erscheint nichts, die Links bleiben */
export function SlabSales({ slab, number }: { slab: Slab; number: string | null }) {
  const t = useTranslations("Slab");
  const format = useFormatter();
  const { company, cert } = slab;
  const key = keyOf(slab);
  const [all, setAll] = useState(false);
  const [state, setState] = useState<{ key: string; answer: SlabMarketAnswer | null } | null>(null);
  useEffect(() => {
    if (!hasMarket({ company, cert })) return;
    let gone = false;
    void loadSales({ company, cert }).then((answer) => { if (!gone) setState({ key, answer }); });
    return () => { gone = true; };
  }, [company, cert, key]);

  if (!hasMarket(slab)) return null;
  if (state?.key !== key) return <p role="status" className="card font-semibold" data-testid="slab-sales-loading">{t("salesLoading")}</p>;
  if (!state.answer) return null;

  const { market, usdPerEur } = state.answer;
  if (!marketFits(slab, number, market)) return <p role="status" className="card font-semibold" data-testid="slab-sales-other">{t("salesOther", { card: market.title })}</p>;

  const dollar = (usd: number) => format.number(usd, { style: "currency", currency: "USD", maximumFractionDigits: usd >= 100 ? 0 : 2 });
  const euro = (usd: number) => format.number(usd / usdPerEur!, { style: "currency", currency: "EUR", maximumFractionDigits: usd >= 100 ? 0 : 2 });
  const price = (usd: number, big = false) => usdPerEur
    ? <>{t("about", { price: euro(usd) })}<span className={`font-sans font-normal text-cream/70 ${big ? "block text-sm" : "ml-1 text-sm"}`}>{dollar(usd)}</span></>
    : dollar(usd);
  const day = (iso: string) => format.dateTime(new Date(iso), { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin" });
  const middle = middlePrice(market.sales);
  const last = market.sales[0];
  const tile = "rounded-xl border-2 border-ink p-3";
  return (
    <section className="card space-y-3" aria-labelledby="slab-sales" data-testid="slab-sales">
      <h2 id="slab-sales" className="text-xl font-bold">{t("salesTitle", { label: [company, market.grade].filter(Boolean).join(" ") })}</h2>
      {last ? (
        <>
          <dl className={`grid gap-2 ${middle ? "grid-cols-2" : ""}`}>
            <div className={`${tile} bg-brand/20`}>
              <dt className="text-sm">{t("lastSale", { date: day(last.date) })}</dt>
              <dd className="font-display text-2xl font-extrabold">{price(last.usd, true)}</dd>
            </div>
            {middle && (
              <div className={tile}>
                <dt className="text-sm">{t("middle", { count: market.sales.length })}</dt>
                <dd className="font-display text-2xl font-extrabold">{price(middle, true)}</dd>
              </div>
            )}
          </dl>
          {market.sales.length >= 3 && <SlabSalesChart key={market.sales[0].date + market.title} currency={usdPerEur ? "EUR" : "USD"} sales={market.sales} value={(usd) => (usdPerEur ? usd / usdPerEur : usd)} money={(usd) => (usdPerEur ? t("about", { price: euro(usd) }) : dollar(usd))} day={day} />}
          <ul className="divide-y divide-line">
            {(all ? market.sales : market.sales.slice(0, FIRST)).map((s, i) => (
              <li key={i} className="flex min-h-11 items-center justify-between gap-3 py-1.5">
                <span className="text-sm">{day(s.date)}{s.place && <> · {s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer" className="link inline-block py-2">{s.place}</a> : s.place}</>}</span>
                <span className="text-right font-bold">{price(s.usd)}</span>
              </li>
            ))}
          </ul>
          {!all && market.sales.length > FIRST && <button type="button" onClick={() => setAll(true)} className="btn btn-ghost min-h-11 w-full text-sm">{t("salesAll", { count: market.sales.length })}</button>}
        </>
      ) : <p>{t(market.salesKnown ? "salesNone" : "salesDown")}</p>}
      {!slab.pop && market.pop && <p data-testid="slab-sales-pop">{market.pop.higher === null ? t("pop", { same: market.pop.same }) : t("popHigher", { same: market.pop.same, higher: market.pop.higher })}</p>}
      <p className="text-sm text-cream/70">{t("salesFor", { card: market.title })} {last && t(usdPerEur ? "salesHint" : "salesHintDollar")}</p>
    </section>
  );
}
