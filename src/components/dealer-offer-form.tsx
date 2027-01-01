"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { FormError } from "@/components/form-error";
import { saveDealerEventOffer, type ShopState } from "@/lib/actions/dealer-profile";
import { DEALER_PRODUCTS, DEALER_TCGS } from "@/lib/event-details";

/** Auswahl der Spiele und Warenarten als antippbare Schilder (für Shop-Angaben und „Das bringe ich mit“) */
export function DealerTagPicker({ tcgs, products, onTcgsChange, onProductsChange }: {
  tcgs: string[];
  products: string[];
  onTcgsChange?: (values: string[]) => void;
  onProductsChange?: (values: string[]) => void;
}) {
  const t = useTranslations("DealerProfile");
  const toggle = (values: string[], key: string, checked: boolean) => checked ? [...new Set([...values, key])] : values.filter((x) => x !== key);
  const chip = "cursor-pointer rounded-full border-2 border-ink px-3 py-1 text-sm font-semibold has-[:checked]:bg-brand has-[:checked]:text-[#120d17] has-[:focus-visible]:outline has-[:focus-visible]:outline-2";
  return (
    <>
      <fieldset className="space-y-1.5">
        <legend className="font-semibold">{t("fieldTcgs")}</legend>
        <div className="flex flex-wrap gap-1.5">
          {DEALER_TCGS.map((x) => (
            <label key={x.key} className={chip}>
              <input type="checkbox" name="tcgs" value={x.key} defaultChecked={onTcgsChange ? undefined : tcgs.includes(x.key)} checked={onTcgsChange ? tcgs.includes(x.key) : undefined} onChange={onTcgsChange ? (event) => onTcgsChange(toggle(tcgs, x.key, event.target.checked)) : undefined} className="sr-only" />
              {x.label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="space-y-1.5">
        <legend className="font-semibold">{t("fieldProducts")}</legend>
        <div className="flex flex-wrap gap-1.5">
          {DEALER_PRODUCTS.map((p) => (
            <label key={p.key} className={chip.replace("has-[:checked]:bg-brand", "has-[:checked]:bg-sun")}>
              <input type="checkbox" name="products" value={p.key} defaultChecked={onProductsChange ? undefined : products.includes(p.key)} checked={onProductsChange ? products.includes(p.key) : undefined} onChange={onProductsChange ? (event) => onProductsChange(toggle(products, p.key, event.target.checked)) : undefined} className="sr-only" />
              {t(`product_${p.key}`)}
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}

/** „Das bringe ich mit“ für eine einzelne Messe (klappt im Händlerprofil auf) */
export function DealerOfferForm({ eventId, initial }: {
  eventId: string;
  initial: { tcgs: string[]; products: string[]; note: string };
}) {
  const t = useTranslations("DealerProfile");
  const [state, action, pending] = useActionState<ShopState, FormData>(saveDealerEventOffer, {});
  return (
    <form action={action} className="mt-3 space-y-3">
      <input type="hidden" name="event" value={eventId} />
      <DealerTagPicker tcgs={initial.tcgs} products={initial.products} />
      <label className="block space-y-1">
        <span className="font-semibold">{t("fieldNote")}</span>
        <textarea name="note" maxLength={300} rows={3} className="input" defaultValue={initial.note} placeholder={t("fieldNotePlaceholder")} />
      </label>
      <FormError code={state.error ? `shop_${state.error}` : undefined} />
      {state.ok && <p role="status" className="text-sm font-semibold text-ok">{t("saved")}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? t("saving") : t("save")}</button>
    </form>
  );
}
