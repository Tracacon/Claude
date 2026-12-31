"use client";

import { InlineIcon } from "@/components/area-icons";
import { useFormatter, useTranslations } from "next-intl";
import { useActionState } from "react";
import { FormError } from "@/components/form-error";
import { setSalePrice, undoSale, type SaleState } from "@/lib/actions/labels";
import { centsToInput } from "@/lib/marketplace";
import type { Sale } from "@/lib/labels-shared";

/** Eine Zeile der Verkaufsliste: aufklappen, um den Betrag zu ändern oder die Abbuchung rückgängig zu machen */
export function SaleRow({ sale }: { sale: Sale }) {
  const t = useTranslations("Labels");
  const format = useFormatter();
  const [price, priceAction, saving] = useActionState<SaleState, FormData>(setSalePrice, {});
  const [undo, undoAction, undoing] = useActionState<SaleState, FormData>(undoSale, {});
  const money = (cents: number) => format.number(cents / 100, { style: "currency", currency: "EUR" });

  return (
    <li>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-2.5 hover:bg-tint/5">
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{sale.quantity > 1 ? `${sale.quantity} × ` : ""}{sale.title}</span>
            <span className="block text-xs text-cream/65">
              {format.dateTime(new Date(sale.sold_at), { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" })} · {sale.outcome === "sold" ? t("sold") : t("traded")}
            </span>
          </span>
          <span className={`shrink-0 font-bold ${sale.price_cents === null ? "text-cream/50" : ""}`}>{sale.price_cents === null ? t("noAmount") : money(sale.price_cents)}</span>
          <span aria-hidden className="shrink-0 text-cream/50 transition group-open:rotate-90">›</span>
        </summary>
        <div className="space-y-3 border-t-2 border-ink/40 bg-night-3/40 px-3 py-3">
          <form action={priceAction} className="flex items-end gap-2">
            <input type="hidden" name="id" value={sale.id} />
            <label className="block flex-1">
              <span className="label">{t("amount")}</span>
              <input name="price" className="input" inputMode="decimal" maxLength={12} defaultValue={centsToInput(sale.price_cents)} />
            </label>
            <button className="btn-primary" disabled={saving}>{t("save")}</button>
          </form>
          {price.ok && <p role="status" className="text-sm font-semibold text-ok">{t("saved")}</p>}
          <FormError code={price.error ? `labels_${price.error}` : undefined} />
          <form action={undoAction} onSubmit={(e) => { if (!confirm(t("undoConfirm"))) e.preventDefault(); }}>
            <input type="hidden" name="id" value={sale.id} />
            <button className="btn-ghost w-full" disabled={undoing}><InlineIcon name="undo" /> {sale.listing_exists ? t("undo") : t("undoEntryOnly")}</button>
          </form>
          <FormError code={undo.error ? `labels_${undo.error}` : undefined} />
        </div>
      </details>
    </li>
  );
}
