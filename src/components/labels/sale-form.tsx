"use client";

/* eslint-disable @next/next/no-img-element -- Bilder kommen direkt aus Supabase Storage */
import { InlineIcon } from "@/components/area-icons";
import { useFormatter, useTranslations } from "next-intl";
import { useActionState, useState, useTransition } from "react";
import { FormError } from "@/components/form-error";
import { Link } from "@/i18n/navigation";
import { sellLabel, undoSale, type SaleState, type SellState } from "@/lib/actions/labels";
import { centsToInput } from "@/lib/marketplace";
import type { SaleOutcome } from "@/lib/labels-shared";

/** Abbuchen nach dem Scan: ein Tipp auf „Verkauft“ oder „Getauscht“, Betrag freiwillig */
export function SaleForm({ code, title, image, priceCents, quantity, open }: {
  code: string;
  /** Inserat ist noch im Shop. Nach dem Abbuchen des letzten Stücks lädt die Seite neu: dann bleibt die Bestätigung stehen. */
  open: boolean;
  title: string;
  image: string | null;
  /** Preis je Stück aus dem Inserat (null = nur Tausch) */
  priceCents: number | null;
  quantity: number;
}) {
  const t = useTranslations("Labels");
  const format = useFormatter();
  const [state, action] = useActionState<SellState, FormData>(sellLabel, {});
  const [undo, undoAction, undoing] = useActionState<SaleState, FormData>(undoSale, {});
  const [pending, start] = useTransition();
  const [qty, setQty] = useState(1);
  const [price, setPrice] = useState("");
  const money = (cents: number) => format.number(cents / 100, { style: "currency", currency: "EUR" });
  const listTotal = priceCents === null ? null : priceCents * qty;

  function submit(outcome: SaleOutcome) {
    const fd = new FormData();
    fd.set("code", code);
    fd.set("outcome", outcome);
    fd.set("quantity", String(qty));
    // Verkauft ohne Eingabe = Preis vom Etikett. Getauscht ohne Eingabe = kein Betrag.
    fd.set("price", price.trim() || (outcome === "sold" && listTotal !== null ? centsToInput(listTotal) : ""));
    start(() => action(fd));
  }

  const head = (
    <div className="flex items-center gap-3">
      <div className="h-24 w-[4.5rem] shrink-0 overflow-hidden rounded-lg border-2 border-ink bg-night-3">
        {image && <img src={image} alt="" className="size-full object-cover" />}
      </div>
      <div className="min-w-0">
        <p className="line-clamp-2 text-lg font-bold leading-tight">{title}</p>
        <p className="text-sm text-cream/75">
          {[priceCents !== null ? t("labelPrice", { price: money(priceCents) }) : t("tradeOnly"), quantity > 1 ? t("pieces", { count: quantity }) : null].filter(Boolean).join(" · ")}
        </p>
      </div>
    </div>
  );

  if (undo.ok) {
    return (
      <section className="card space-y-4" role="status">
        <p className="text-lg font-bold"><InlineIcon name="undo" /> {undo.ok === "restored" ? t("undone") : t("undoneRemoved")}</p>
        <Link href="/haendler/verkauf" className="btn-primary w-full"><InlineIcon name="camera" /> {t("scanNext")}</Link>
      </section>
    );
  }

  if (state.done) {
    const d = state.done;
    return (
      <section className="card space-y-4 border-ok" data-testid="abgebucht">
        <div role="status" className="space-y-1">
          <p className="text-2xl font-black"><InlineIcon name="done" /> {d.outcome === "sold" ? t("doneSold") : t("doneTraded")}</p>
          <p className="text-cream/85">
            {[d.cents !== null ? t("doneAmount", { amount: money(d.cents) }) : t("doneNoAmount"), d.left > 0 ? t("doneLeft", { count: d.left }) : t("doneGone")].join(" ")}
          </p>
        </div>
        {head}
        <Link href="/haendler/verkauf" className="btn-primary w-full"><InlineIcon name="camera" /> {t("scanNext")}</Link>
        <div className="flex flex-wrap gap-2">
          <Link href="/haendler/verkaeufe" className="btn-ghost flex-1 whitespace-nowrap"><InlineIcon name="receipt" /> {t("toSales")}</Link>
          <form action={undoAction} className="flex-1">
            <input type="hidden" name="id" value={d.saleId} />
            <button className="btn-ghost w-full whitespace-nowrap" disabled={undoing}><InlineIcon name="undo" /> {t("undo")}</button>
          </form>
        </div>
        <FormError code={undo.error ? `labels_${undo.error}` : undefined} />
      </section>
    );
  }

  if (!open) {
    return (
      <div className="card space-y-3">
        <p className="font-semibold">{t("alreadySold", { title })}</p>
        <p className="text-sm text-cream/80">{t("alreadySoldHint")}</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/haendler/verkaeufe" className="btn-primary flex-1 whitespace-nowrap"><InlineIcon name="receipt" /> {t("toSales")}</Link>
          <Link href="/haendler/verkauf" className="btn-ghost flex-1 whitespace-nowrap"><InlineIcon name="camera" /> {t("scanNext")}</Link>
        </div>
      </div>
    );
  }

  return (
    <section className="card space-y-4">
      {head}
      {quantity > 1 && (
        <div>
          <span className="label" id="anzahl">{t("howMany")}</span>
          <div className="flex items-center gap-3" role="group" aria-labelledby="anzahl">
            <button type="button" className="btn-ghost px-5" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label={t("less")}>−</button>
            <span className="min-w-12 text-center font-display text-3xl font-black" aria-live="polite">{qty}</span>
            <button type="button" className="btn-ghost px-5" onClick={() => setQty((q) => Math.min(quantity, q + 1))} disabled={qty >= quantity} aria-label={t("more")}>+</button>
            <span className="text-sm text-cream/70">{t("ofPieces", { count: quantity })}</span>
          </div>
        </div>
      )}
      <label className="block">
        <span className="label">{t("amount")}</span>
        <input
          className="input" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)}
          placeholder={listTotal !== null ? centsToInput(listTotal) : "0"} maxLength={12} aria-describedby="betrag-hinweis"
        />
        <span id="betrag-hinweis" className="hint block">{listTotal !== null ? t("amountHint", { price: money(listTotal) }) : t("amountHintTrade")}</span>
      </label>
      <FormError code={state.error ? `labels_${state.error}` : undefined} />
      <div className="grid grid-cols-2 gap-3">
        <button type="button" className="btn-primary min-h-16 text-xl" disabled={pending} onClick={() => submit("sold")}><InlineIcon name="done" /> {t("sold")}</button>
        <button type="button" className="btn-ghost min-h-16 text-xl" disabled={pending} onClick={() => submit("traded")}><InlineIcon name="swap" /> {t("traded")}</button>
      </div>
    </section>
  );
}
