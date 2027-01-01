"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { OfferIcon } from "@/components/offer-icon";
import { useRouter } from "@/i18n/navigation";
import { PendingLink } from "@/components/pending-link";
import { quickMark } from "@/lib/actions/listings";
import { centsToInput, parseEuroToCents } from "@/lib/marketplace";
import {
  activeMarkToggles,
  MARK_OPTIONS,
  MARK_TOGGLES,
  toggleMarkOption,
  type MarkOption,
  type MarkToggle,
} from "@/lib/quick-mark-logic";

export { MARK_OPTIONS, type MarkOption };

/**
 * Drei kombinierbare Schalter (Tauschen, Verkaufen, Verschenken):
 * - Tauschen und Verkaufen lassen sich gleichzeitig anhaken (`sell_or_trade`)
 * - Verschenken schließt sich gegenseitig mit Tauschen und Verkaufen aus
 * - Alle drei abgewählt = nur in der Sammlung (`collection`)
 */
export function MarkButtons({
  value,
  onPick,
  disabled,
  name,
}: {
  value: MarkOption;
  onPick: (o: MarkOption) => void;
  disabled?: boolean;
  /** Als Formularfeld (verstecktes Feld mit dem gewählten Status) */
  name?: string;
}) {
  const t = useTranslations("QuickMark");
  const tOffer = useTranslations("Offer");
  const active = activeMarkToggles(value);

  const cls = (on: boolean) =>
    `relative flex min-h-[4.5rem] flex-col items-center justify-center gap-1.5 rounded-2xl border-2 px-2 py-2.5 text-xs font-bold leading-tight transition-all ${
      on
        ? "border-brand bg-brand text-on-brand shadow-sm"
        : "border-line bg-night/70 text-cream/85 hover:border-brand/60 hover:bg-night-2"
    }`;

  function handleToggle(toggle: MarkToggle) {
    onPick(toggleMarkOption(value, toggle));
  }

  return (
    <div className="space-y-2">
      {name && <input type="hidden" name={name} value={value} />}
      <div className="grid grid-cols-3 gap-2.5" role="group" aria-label={t("markAs")}>
        {MARK_TOGGLES.map((toggle) => {
          const on = active[toggle];
          return (
            <button
              key={toggle}
              type="button"
              disabled={disabled}
              onClick={() => handleToggle(toggle)}
              aria-pressed={on}
              className={cls(on)}
            >
              <span
                aria-hidden
                className={`absolute right-2 top-2 grid size-4 place-items-center rounded-full border text-[10px] font-black leading-none ${
                  on
                    ? "border-on-brand/40 bg-on-brand/20 text-on-brand"
                    : "border-cream/25 bg-transparent text-transparent"
                }`}
              >
                ✓
              </span>
              <OfferIcon offer={toggle} className="size-6" />
              <span>{tOffer(toggle)}</span>
            </button>
          );
        })}
      </div>
      <p className="text-[11px] text-cream/55">{t("toggleHint")}</p>
    </div>
  );
}

/**
 * Schnell markieren (im Binder-Fenster und auf der Kartenseite):
 * Ein Tipp schaltet Tauschen, Verkaufen oder Verschenken ein/aus (Tauschen + Verkaufen kombinierbar,
 * Verschenken exklusiv, alles abgewählt = nur Sammlung); bei Verkauf erscheint das Preisfeld.
 * Fehlt etwas (Rückseite, Titel), führt „Jetzt ergänzen“ zum Bearbeiten.
 */
export function QuickMarkPanel({
  listingId,
  mark,
  offer,
  priceCents,
  negotiable: initialNegotiable,
  returnTo,
  onMarked,
}: {
  listingId: string;
  /** Aktuelle Markierung, null = nur Sammlung */
  mark: string | null;
  offer: string;
  priceCents: number | null;
  negotiable: boolean;
  /** Rücksprung nach dem Ergänzen (z. B. Binder oder Kartenseite) */
  returnTo: string;
  onMarked?: (mark: string | null, offer: string, priceCents: number | null) => void;
}) {
  const t = useTranslations("QuickMark");
  const tErr = useTranslations("Errors");
  const tL = useTranslations("Listing");
  const router = useRouter();
  const current = (mark ?? "collection") as MarkOption;
  const [choice, setChoice] = useState<MarkOption>(current);
  const [price, setPrice] = useState(centsToInput(priceCents));
  const [negotiable, setNegotiable] = useState(initialNegotiable);
  const [error, setError] = useState<string | undefined>();
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const needsPrice = choice === "sell" || choice === "sell_or_trade";

  function apply(opt: MarkOption) {
    setError(undefined);
    setSaved(false);
    // Dieselbe Umrechnung wie beim Speichern, damit „12.50“ hier nicht als 1.250 € erscheint
    const withPrice = opt === "sell" || opt === "sell_or_trade";
    const cents = withPrice ? parseEuroToCents(price) : null;
    if (withPrice && (cents === null || Number.isNaN(cents))) {
      setError(cents === null ? "price_required" : "invalid_price");
      return;
    }
    startTransition(async () => {
      const r = await quickMark(listingId, opt, price, negotiable).catch(() => ({ error: "generic" }));
      if (r.error) {
        setError(r.error);
        // Nicht gespeichert (z. B. kein Netz): wieder die bisherige Markierung zeigen
        if (r.error === "generic" && !withPrice) setChoice(current);
        return;
      }
      setSaved(true);
      onMarked?.(opt === "collection" ? null : opt, opt === "collection" ? offer : opt, cents);
      router.refresh();
    });
  }

  function pick(opt: MarkOption) {
    setChoice(opt);
    setError(undefined);
    setSaved(false);
    if (opt !== "sell" && opt !== "sell_or_trade") apply(opt);
  }

  const editHref = `/marktplatz/${listingId}/bearbeiten?zurueck=${encodeURIComponent(returnTo)}${choice !== current ? `&angebot=${choice}` : ""}`;
  const missing = error === "front_back_required" || error === "title_required" || error === "tcg_required";

  return (
    <div className="space-y-3">
      <MarkButtons value={choice} onPick={pick} disabled={pending} />
      {needsPrice && (
        <div className="flex items-center gap-3 rounded-2xl border-[3px] border-ink bg-night-2 px-4 py-2 shadow-pop">
          <span className="text-2xl font-black text-brand-ink" aria-hidden>€</span>
          <input
            value={price}
            disabled={pending}
            onChange={(e) => {
              // Geänderter Preis ist noch nicht gespeichert: alte Meldung ausblenden
              setPrice(e.target.value);
              setSaved(false);
              setError(undefined);
            }}
            inputMode="decimal"
            placeholder={tL("priceHint")}
            aria-label={tL("price")}
            className="min-w-[6.5rem] flex-1 bg-transparent py-1.5 text-2xl font-black outline-none placeholder:text-base placeholder:font-normal placeholder:text-cream/40"
          />
          {/* Darf umbrechen, damit der Preis auch in schmalen Kästen ganz zu sehen ist */}
          <label className="flex min-w-0 items-center gap-2 break-words text-sm leading-tight [hyphens:auto]">
            <input type="checkbox" checked={negotiable} disabled={pending} onChange={(e) => { setNegotiable(e.target.checked); setSaved(false); }} className="size-5 shrink-0 accent-brand" />
            {tL("negotiable")}
          </label>
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm">
          <p>{tErr.has(error) ? tErr(error) : tErr("generic")}</p>
          {missing && (
            <PendingLink href={editHref} className="btn-primary mt-2 w-full" pendingLabel={t("opening")}>
              {t("complete")}
            </PendingLink>
          )}
        </div>
      )}
      {needsPrice && (
        <button type="button" className="btn-primary w-full" disabled={pending || price.trim() === ""} onClick={() => apply(choice)}>
          {pending ? t("saving") : t("apply")}
        </button>
      )}
      {!needsPrice && pending && <p className="text-center text-sm text-cream/70">{t("saving")}</p>}
      {saved && !pending && <p role="status" className="text-center text-sm font-semibold text-ok">✓ {t("saved")}</p>}
    </div>
  );
}
