"use client";
/* eslint-disable @next/next/no-img-element -- eigene Scan-Fotos (Daten-Adressen) und Kartenbilder aus der Kartendatenbank */

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Link } from "@/i18n/navigation";
import type { ScanHit } from "@/lib/card-scan";
import { isOnePieceId } from "@/lib/card-game-pick";
import { pricesFor, referencePrice, type CardPrices } from "@/lib/card-prices-shared";
import { cardmarketFilter, cardmarketLookupUrl, cardmarketProductUrl } from "@/lib/cardmarket";
import { CARD_LANGUAGES } from "@/lib/marketplace";
import { SLAB_COMPANIES, certUrl, cleanCert, ebaySoldUrl, gradesFor, haggle, parseCardAndGrade, priceChartingUrl, type Slab, type SlabCompany } from "@/lib/slab";
import { CardPriceBox } from "@/components/card-price-box";
import { guestAccountHref } from "./guest-offer";
import { Arrow, SlabSales, useSlabSales } from "./slab-sales";
import { HitPicker } from "./scan-review";
import type { ScanItem } from "./scan-types";

const row = "flex min-h-12 cursor-pointer items-center gap-2 font-semibold";
const chip = (on: boolean) => `min-h-11 rounded-full border-2 text-base font-bold ${on ? "border-ink bg-brand text-on-brand" : "border-line text-cream/80"}`;

/** Suchwörter der Karte für eBay: deutscher Name nur bei deutschen Karten, sonst der englische */
function cardWords(h: ScanHit | null, slab: Slab, language: string | null) {
  if (!h) return [slab.name, slab.number].filter(Boolean).join(" ");
  // Japanische Karten haben oft keinen englischen Namen in der Kartendatenbank, das Etikett schon
  return [language === "de" ? h.name : (h.name_en ?? slab.name ?? h.name), h.number].filter(Boolean).join(" ");
}

/**
 * Preis-Check für einen Slab: Angaben vom Etikett zum Prüfen, verkaufte Artikel bei eBay, Prüfseite der
 * Bewertungsfirma und Verhandlungshilfe mit dem selbst eingetippten Preis.
 */
export function ScanSlab({ item, slab, prices = null, guest = false, messe = false, onChange, onNext, onShare }: {
  item: ScanItem;
  slab: Slab;
  /** Cardmarket-Preise derselben Karte ohne Bewertung */
  prices?: CardPrices | null;
  guest?: boolean;
  messe?: boolean;
  onChange: (patch: Partial<ScanItem>) => void;
  onNext: () => void;
  onShare?: () => void;
}) {
  const t = useTranslations("Slab");
  const tScan = useTranslations("ScanMode");
  const tPrice = useTranslations("PriceCheck");
  const tLang = useTranslations("CardLanguage");
  const tFeed = useTranslations("Feed");
  const locale = useLocale();
  const format = useFormatter();
  const [price, setPrice] = useState("");

  const h = item.picked >= 0 ? (item.hits[item.picked] ?? null) : null;
  const nameOf = (x: ScanHit) => (locale === "de" ? x.name : (x.name_en ?? x.name));
  // Japanische Karte: der lesbare englische Name vorn, der japanische klein darunter
  const foreign = h && /[\u3040-\u30ff\u3400-\u9fff]/.test(h.name) ? (h.name_en ?? slab.name) : null;
  const title = h ? (foreign ?? nameOf(h)) : (slab.name ?? tScan("unknown"));
  const words = cardWords(h, slab, item.language);
  const check = certUrl(slab);
  const parts = haggle(price);
  // Ohne Treffer in der Kartendatenbank zählen die Wörter vom Etikett oder die eigene Eingabe
  // „Glurak ex 199/165“ von Hand: Die Nummer steht dann mit im Namen
  const typed = h ? null : (slab.name?.match(/\b(?:(?:OP|ST|EB|PRB)\d{2}-\d{3}|[A-Z]{0,4}\d+\/[A-Z]{0,4}\d+)\b/i)?.[0] ?? null);
  const name = h ? (h.name_en ?? slab.name ?? h.name) : typed ? slab.name!.replace(typed, "").trim() : slab.name;
  const number = h?.number ?? slab.number ?? typed;
  const onepiece = h ? isOnePieceId(h.id) : /^(OP|ST|EB|PRB)\d{2}-/i.test(number ?? "");
  const cardmarket = prices?.idProduct
    ? cardmarketFilter(cardmarketProductUrl(prices.idProduct, locale), { language: item.language })
    : cardmarketLookupUrl({ name: name || (number ?? ""), name_en: null, number, onepiece }, locale, { language: item.language });
  // Kennt die App die Preise, stehen sie im Kasten samt Link zu Cardmarket, sonst nur der Link
  const known = prices && pricesFor(prices, null) ? prices : null;
  const rawPrice = known ? referencePrice(pricesFor(known, null)!.set) : null;
  const euro = (v: number) => format.number(v, { style: "currency", currency: "EUR", minimumFractionDigits: Number.isInteger(v) ? 0 : 2 });
  const { state, answer, problem } = useSlabSales(slab, slab.number ?? number, !guest && !messe);
  const pop = slab.pop ?? (state === "ready" ? answer?.market.pop : null);
  // Alle Seiten zum Nachsehen an einer Stelle, je Kachel ein Wort und wozu sie gut ist
  const links = [
    ...(words ? [
      { id: "ebay", href: ebaySoldUrl(slab, words), name: "eBay", text: t("linkEbay") },
      { id: "pricecharting", href: priceChartingUrl(name || "", number, item.language), name: "PriceCharting", text: t("linkHistory") },
      { id: "cardmarket", href: cardmarket, name: "Cardmarket", text: t("linkRaw") },
    ] : []),
    { id: "check", href: check.href, name: slab.company, text: !check.direct && slab.cert ? t("typeCert", { cert: slab.cert }) : t("linkCheck") },
  ];
  const img = h?.image ?? item.thumb;
  const label = [slab.company, slab.grade].filter(Boolean).join(" ");
  const form = (extra: Record<string, string>) => `/marktplatz/neu?${new URLSearchParams({
    hand: "1", scan: "1", art: "slab", bewertung: label, karte: h?.id ?? "", name: title, code: h?.code ?? "", nummer: h?.number ?? slab.number ?? "",
    spiel: onepiece ? "one_piece" : "pokemon", sprache: item.language ?? "", ...extra,
  })}`;

  return (
    <div className="mx-auto max-w-lg space-y-4 pb-32" data-no-swipe data-testid="slab-result">
      <h1 className="text-2xl font-bold">{tScan("priceTitle")}</h1>

      <section className="card space-y-2 pb-2" aria-label={title}>
        <div className="flex items-start gap-3">
          {img && <img src={img} alt="" className="h-32 w-[92px] shrink-0 rounded-md border-2 border-ink object-cover" />}
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xl font-bold leading-tight">{title}</p>
              <p className="shrink-0 rounded-lg border-2 border-ink bg-sun px-2 font-display text-xl font-extrabold text-ink" data-testid="slab-label">{label}</p>
            </div>
            {(h || slab.number) && <p className="text-sm text-cream/70">{h ? [foreign && h.name, h.set, h.number].filter(Boolean).join(" · ") : slab.number}</p>}
            {(slab.cert || pop) && (
              <p className="flex flex-wrap gap-x-3 text-sm">
                {slab.cert && <span>{t("cert")} <strong className="select-all">{slab.cert}</strong></span>}
                {pop && <span data-testid="slab-pop">{pop.higher === null ? t("pop", { same: pop.same }) : t("popHigher", { same: pop.same, higher: pop.higher })}</span>}
              </p>
            )}
            {h && !item.sure && <p className="text-sm font-bold text-sun">{tScan("check")}</p>}
          </div>
        </div>
        {item.hits.length > 1 && !item.sure && (
          <HitPicker label={tScan("whichCard")} hits={item.hits} picked={item.picked} nameOf={nameOf} onPick={(i) => onChange({ picked: i, sure: true })} />
        )}
        <details className="group border-t border-line" open={!slab.grade || undefined} data-testid="slab-edit">
          <summary className={row}><span className="flex-1">{t("edit")}</span><Arrow /></summary>
          <div className="space-y-3">
        <div role="group" aria-labelledby="slab-grade-label">
          <p id="slab-grade-label" className="label">{slab.grade ? t("gradeRight") : t("gradeMissing")}</p>
          <div className="grid grid-cols-5 gap-1.5">
            {gradesFor(slab.company, slab.grade).map((g) => (
              <button key={g} type="button" aria-pressed={slab.grade === g} onClick={() => onChange({ slab: { ...slab, grade: g, ...(g === slab.grade ? {} : { pop: undefined }) } })} className={chip(slab.grade === g)}>
                {format.number(Number(g))}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label htmlFor="slab-language" className="label">{tScan("language")}</label>
          <select id="slab-language" value={item.language ?? ""} onChange={(e) => onChange({ language: e.target.value || null })} className="input py-2 text-sm">
            <option value="">–</option>
            {CARD_LANGUAGES.map((l) => <option key={l} value={l}>{tLang(l)}</option>)}
          </select>
        </div>
          </div>
        </details>
      </section>

      <section className="card space-y-3" aria-labelledby="slab-price-title">
        <h2 id="slab-price-title" className="text-xl font-bold">{t("priceTitle", { label })}</h2>
        <SlabSales company={slab.company} state={state} answer={answer} problem={problem} />
        {!words && <p className="error">{t("cardMissing")}</p>}
        <ul className="grid grid-cols-2 gap-2" data-testid="slab-links">
          {links.map((l) => (
            <li key={l.id}>
              <a href={l.href} target="_blank" rel="noopener noreferrer" className="flex h-full min-h-14 flex-col justify-center rounded-xl border-2 border-ink px-3 py-1.5">
                <span className="font-bold">{l.name}</span>
                <span className="text-sm text-cream/70">{l.text}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <div className="card divide-y divide-line py-1">
        {known && (
          <details className="group" data-testid="slab-raw-prices">
            <summary className={row}><span className="flex-1">{t("rawPrices")}</span>{rawPrice && <span className="font-bold">{euro(rawPrice.price)}</span>}<Arrow /></summary>
            <div className="pb-3"><CardPriceBox prices={known} name={name || null} language={item.language} tcg={onepiece ? "one_piece" : "pokemon"} number={number} /></div>
          </details>
        )}
        <details className="group" data-testid="slab-haggle">
          <summary className={row}><span className="flex-1">{t("haggle")}</span><Arrow /></summary>
          <div className="space-y-3 pb-3">
            <div className="flex items-center gap-3">
              <label htmlFor="slab-price" className="flex-1 text-sm font-bold">{t("haggleAsk")}</label>
              <div className="flex items-center gap-1.5 font-bold">
                <input id="slab-price" inputMode="decimal" autoComplete="off" maxLength={12} value={price} onChange={(e) => setPrice(e.target.value)} className="input w-28 text-right text-lg font-bold" />€
              </div>
            </div>
            {parts && (
              <dl className="grid grid-cols-3 gap-2" data-testid="slab-haggle-values" aria-live="polite">
                {parts.map((p) => (
                  <div key={p.percent} className="rounded-xl bg-brand/20 px-1 py-2 text-center">
                    <dt className="text-sm font-bold">{p.percent} %</dt>
                    <dd className="font-display text-xl font-extrabold">{euro(p.value)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </details>
        <details className="group" data-testid="slab-tips">
          <summary className={row}><span className="flex-1">{t("tips")}</span><Arrow /></summary>
          <ul className="list-disc space-y-1.5 pb-3 pl-5 text-sm">
            {words && <><li>{t("ebayHint")}</li><li>{t("pricechartingHint")}</li></>}
            {slab.company === "PSA" && slab.cert && <li>{t("psaSales")}</li>}
            <li>{t("certHint")}</li>
          </ul>
        </details>
      </div>

      {h && onShare && (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn-ghost min-h-11 text-sm" onClick={onShare}>{tFeed("cardPostShow")}</button>
          <Link href={form({})} className="btn-ghost min-h-11 text-center text-sm">{tFeed("cardPostOffer")}</Link>
        </div>
      )}
      {/* Falsch als Slab erkannt: zurück zum normalen Preis der Karte */}
      {h && <button type="button" onClick={() => onChange({ slab: undefined })} className="link mx-auto block min-h-11 text-sm">{t("notSlab")}</button>}

      <div className="fixed inset-x-0 bottom-0 z-30 border-t-[3px] border-ink bg-night-2 px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3">
        <div className="mx-auto flex max-w-lg gap-2">
          <button type="button" onClick={onNext} className="btn btn-primary flex-1">{tPrice("next")}</button>
          {!messe && (guest
            ? <a href={guestAccountHref(locale, "neu")} className="btn btn-ghost">{tPrice("guestCollect")}</a>
            : <Link href={form({ sammlung: "1" })} className="btn btn-ghost">{tPrice("collect")}</Link>)}
        </div>
      </div>
    </div>
  );
}

/**
 * Slab von Hand eingeben (ältere Slabs, spiegelndes Etikett). Kostet keinen Scan.
 * initial: Firma und Nummer vom QR-Code auf der Rückseite. looking: Die App sucht gerade die Karte zur Nummer.
 * onFront: Slab umdrehen und die Karte vorn erkennen lassen (fehlt, wenn keine Scans mehr übrig sind, dann bleibt das Eintippen).
 */
export function SlabForm({ initial = null, looking = false, onFront, onBack, onDone }: { initial?: Slab | null; looking?: boolean; onFront?: () => void; onBack: () => void; onDone: (slab: Slab) => void }) {
  const t = useTranslations("Slab");
  const [company, setCompany] = useState<SlabCompany>(initial?.company ?? "PSA");
  const [error, setError] = useState<"cert" | "card" | null>(null);
  const fields = (
      <div className="card space-y-4">
        <div role="group" aria-labelledby="slab-company-label">
          <p id="slab-company-label" className="label">{t("company")}</p>
          <div className="grid grid-cols-3 gap-2">
            {SLAB_COMPANIES.map((c) => <button key={c} type="button" aria-pressed={company === c} onClick={() => setCompany(c)} className={chip(company === c)}>{c}</button>)}
          </div>
        </div>
        <div>
          <label htmlFor="slab-card" className="label">{t("card")}</label>
          <input id="slab-card" name="card" maxLength={100} autoComplete="off" placeholder={t("cardExample")} aria-invalid={error === "card"} aria-describedby="slab-card-hint" className="input" />
          <p id="slab-card-hint" className="mt-1 text-sm text-cream/70">{t("cardHint")}</p>
          {error === "card" && <p role="alert" className="error mt-1">{t("cardError")}</p>}
        </div>
        <div>
          <label htmlFor="slab-cert" className="label">{t("certField")}</label>
          <input id="slab-cert" name="cert" defaultValue={initial?.cert ?? ""} maxLength={20} autoComplete="off" inputMode={company === "TAG" ? "text" : "numeric"} placeholder={t("certExample")} aria-invalid={error === "cert"} className="input" />
          {error === "cert" && <p role="alert" className="error mt-1">{t("certError")}</p>}
        </div>
      </div>
  );
  return (
    <form
      noValidate
      className="mx-auto max-w-lg space-y-4 pb-32"
      data-testid="slab-form"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const typed = String(data.get("cert") ?? "").trim();
        const cert = cleanCert(typed);
        const { card, grade } = parseCardAndGrade(String(data.get("card") ?? ""));
        if (typed && !cert) return setError("cert");
        if (!card) return setError("card");
        // Die Note aus dem QR-Code (CGC) gilt nur für diesen Slab
        const same = initial && company === initial.company && cert === initial.cert;
        onDone({ company, grade: grade ?? (same ? initial.grade : null), cert, name: card, number: null, language: null });
      }}
    >
      <h1 className="text-2xl font-bold">{t(onFront ? "backTitle" : "formTitle")}</h1>
      {initial?.cert ? (
        <div className="card space-y-3" role="status" data-testid="slab-qr">
          <p className="font-bold">{t("qrRead", { slab: [initial.company, initial.grade].filter(Boolean).join(" "), cert: initial.cert })}</p>
          {looking ? <p className="font-semibold" data-testid="psa-looking">{t("psaLooking")}</p> : <p>{t(onFront ? "turnOver" : "qrNext")}</p>}
          <a href={certUrl(initial).href} target="_blank" rel="noopener noreferrer" className="btn btn-ghost w-full">{t(initial.company === "PSA" ? "checkPsa" : "check", { company: initial.company })}</a>
          <p className="text-sm">{t("certHint")}</p>
        </div>
      ) : <p>{t("formIntro")}</p>}
      {onFront ? (
        <details className="rounded-2xl border-2 border-line px-3">
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold">{t("typeInstead")}</summary>
          <div className="space-y-3 pb-3">
            {fields}
            <button type="submit" className="btn btn-ghost w-full">{t("search")}</button>
          </div>
        </details>
      ) : fields}
      <p className="rounded-2xl border-2 border-line p-3 text-sm font-semibold">{t("tip")}</p>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t-[3px] border-ink bg-night-2 px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3">
        <div className="mx-auto flex max-w-lg gap-2">
          <button type="button" onClick={onBack} className="btn btn-ghost">{t("back")}</button>
          {onFront
            ? <button type="button" onClick={onFront} className="btn btn-primary flex-1">{t("scanFront")}</button>
            : <button type="submit" className="btn btn-primary flex-1">{t("search")}</button>}
        </div>
      </div>
    </form>
  );
}
