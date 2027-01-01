"use client";
/* eslint-disable @next/next/no-img-element -- Bilder kommen direkt aus Supabase Storage */

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { InlineIcon } from "@/components/area-icons";
import { ShareIcon } from "@/components/icons";
import { FormError } from "@/components/form-error";
import { QuickMarkPanel } from "@/components/quick-mark-panel";
import { PendingLink } from "@/components/pending-link";
import { quickDelete } from "@/lib/actions/listings";
import { REMOVAL_REASONS } from "@/lib/marketplace";
import { resolveSheetCardPrice } from "@/lib/quick-mark-logic";
import { BinderPicker, type BinderChoice } from "./binder-picker";
import type { PocketCard } from "./binder-view";

const EyeIcon = () => (
  <svg viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

const EditIcon = () => (
  <svg viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
  </svg>
);

const TrashIcon = () => (
  <svg viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />
  </svg>
);

/** Inhalt des Binder-Kartenmenüs (separat exportiert für direkte Unit-Render-Tests ohne Portal). */
export function QuickMarkSheetBody({
  card,
  returnTo,
  onClose,
  onMarked,
  onDeleted,
  binders,
  binderId = null,
  onMoved,
}: {
  card: PocketCard;
  returnTo: string;
  onClose: () => void;
  onMarked: (mark: PocketCard["mark"], offer: string, priceCents: number | null) => void;
  /** Karte wurde gelöscht */
  onDeleted: () => void;
  /** Eigene Binder: damit lässt sich die Karte direkt verschieben */
  binders?: BinderChoice[];
  /** Binder, in dem die Karte liegt (null = ohne Binder) */
  binderId?: string | null;
  onMoved?: (binder: BinderChoice, ids: string[]) => void;
}) {
  const t = useTranslations("QuickMark");
  const tBinder = useTranslations("Binder");
  // Ohne Binder ist das Einsortieren das Wichtigste: Auswahl gleich offen
  const [moving, setMoving] = useState(binderId === null);
  const tFeed = useTranslations("Feed");
  const tOffer = useTranslations("Offer");
  const tListing = useTranslations("Listing");
  const format = useFormatter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [deleting, startDelete] = useTransition();
  const remove = (reason: string) =>
    startDelete(async () => {
      setError(undefined);
      const result = await quickDelete(card.id, reason);
      if (result.error) setError(result.error);
      else onDeleted();
    });

  const resolvedPrice = resolveSheetCardPrice(card);
  const formattedPrice =
    resolvedPrice.cents !== null && resolvedPrice.cents > 0
      ? format.number(resolvedPrice.cents / 100, { style: "currency", currency: "EUR" })
      : null;
  const sourceLabel = resolvedPrice.source
    ? resolvedPrice.isTotalForMultiple
      ? t("priceSourceTotal", { source: t(`priceSource_${resolvedPrice.source}`), count: card.quantity })
      : t(`priceSource_${resolvedPrice.source}`)
    : t("priceNone");

  return (
    <div className="relative max-h-[100dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border-t-2 border-ink bg-night-2 p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] shadow-2xl sm:rounded-3xl sm:border-2">
      <div aria-hidden className="mx-auto mb-3.5 h-1.5 w-10 rounded-full bg-tint/25 sm:hidden" />

      {/* Kopfbereich: Karte + Titel/Status links, Preis-Kachel rechts */}
      <div className="flex items-start gap-3">
        <span className="block aspect-[63/88] w-14 shrink-0 overflow-hidden rounded-lg border-2 border-ink bg-night-3 shadow-sm">
          {card.front && <img src={card.front} alt="" className="h-full w-full object-cover" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 font-bold leading-snug text-cream">{card.title}</p>
          <span className="mt-1 inline-flex items-center rounded-full border border-line bg-night/60 px-2.5 py-0.5 text-xs font-semibold text-cream/80">
            {card.mark ? tOffer(card.mark) : t("onlyCollection")}
          </span>
        </div>
        <div className="shrink-0 rounded-xl border border-line bg-night/70 px-3 py-1.5 text-right">
          <p className="font-display text-lg font-black leading-tight text-cream">
            {formattedPrice ?? "–"}
          </p>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-cream/55">
            {sourceLabel}
          </p>
        </div>
      </div>

      {binders && onMoved && (
        <div className="mt-3.5">
          {moving ? (
            <>
              <p className="mb-2 font-bold">{tBinder(binderId ? "moveOther" : "moveTitle")}</p>
              <BinderPicker ids={[card.id]} binders={binders} currentId={binderId} onMoved={onMoved} />
            </>
          ) : (
            <button
              type="button"
              onClick={() => setMoving(true)}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-line bg-night/70 px-3 py-2 text-sm font-bold text-cream transition-colors hover:border-brand/70 hover:bg-night"
            >
              <InlineIcon name="folder" /> {tBinder("moveOther")}
            </button>
          )}
        </div>
      )}

      {/* Aktionen: Ansehen & Bearbeiten als vollwertige Buttons */}
      <div className="mt-3.5 grid grid-cols-2 gap-2.5">
        <PendingLink
          href={`/marktplatz/${card.id}`}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-night/70 px-3 py-2 text-sm font-bold text-cream transition-colors hover:border-brand/70 hover:bg-night"
          pendingLabel={t("opening")}
        >
          <EyeIcon />
          <span>{t("view")}</span>
        </PendingLink>
        <PendingLink
          href={`/marktplatz/${card.id}/bearbeiten?zurueck=${encodeURIComponent(returnTo)}`}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-night/70 px-3 py-2 text-sm font-bold text-cream transition-colors hover:border-brand/70 hover:bg-night"
          pendingLabel={t("opening")}
        >
          <EditIcon />
          <span>{t("edit")}</span>
        </PendingLink>
        <PendingLink href={`/beitrag/neu?karte=${card.id}`}
          className="col-span-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-night/70 px-3 py-2 text-sm font-bold text-cream transition-colors hover:border-brand/70"
          pendingLabel={t("opening")}>
          <ShareIcon className="size-4" />
          <span>{tFeed("cardPostShow")}</span>
        </PendingLink>
      </div>

      {/* 3 kombinierbare Schalter */}
      <div className="mt-4 border-t border-line/70 pt-3.5">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-cream/60">{t("markAs")}</p>
        <QuickMarkPanel
          listingId={card.id}
          mark={card.mark}
          offer={card.offer}
          priceCents={card.price_cents}
          negotiable={card.negotiable}
          returnTo={returnTo}
          onMarked={(mark, offer, cents) => {
            onMarked(mark as PocketCard["mark"], offer, cents);
          }}
        />
      </div>

      {/* Unten: zurück oder löschen (mit Rückfrage) */}
      {confirming ? (
        <div className="mt-3 space-y-3 rounded-xl border-2 border-danger/60 p-3" role="group" aria-label={t("delete")}>
          <p className="text-sm font-semibold">
            {t(card.mark ? "deleteConfirmOffer" : "deleteConfirm")}
            {card.quantity > 1 && ` ${t("deleteAllCopies", { count: card.quantity })}`}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {/* Inserate: der Grund ist zugleich die Bestätigung, wie auf der Kartenseite */}
            {(card.mark ? REMOVAL_REASONS : (["other"] as const)).map((reason) => (
              <button key={reason} type="button" className="btn-danger min-h-11" disabled={deleting} onClick={() => remove(reason)}>
                {card.mark ? tListing(`removal_${reason}`) : t("deleteYes")}
              </button>
            ))}
            <button type="button" className={`btn-ghost min-h-11 ${card.mark ? "col-span-2" : ""}`} disabled={deleting} onClick={() => setConfirming(false)}>{t("cancel")}</button>
          </div>
          <FormError code={error} />
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-line bg-night/50 px-3 text-sm font-bold text-cream/85 transition-colors hover:border-brand/60 hover:text-cream"
          >
            <span aria-hidden>←</span>
            <span>{t("back")}</span>
          </button>
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-danger/60 bg-night/50 px-3 text-sm font-bold text-danger transition-colors hover:border-danger"
          >
            <TrashIcon />
            <span>{t("delete")}</span>
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Schnell-Menü für eine Karte direkt im Binder (unten).
 */
export function QuickMarkSheet({
  card,
  returnTo,
  onClose,
  onMarked,
  onDeleted,
  binders,
  binderId,
  onMoved,
}: {
  binders?: BinderChoice[];
  binderId?: string | null;
  onMoved?: (binder: BinderChoice, ids: string[]) => void;
  card: PocketCard;
  /** Binder-Adresse: nach dem Ergänzen geht es hierhin zurück */
  returnTo: string;
  onClose: () => void;
  onMarked: (mark: PocketCard["mark"], offer: string, priceCents: number | null) => void;
  /** Karte wurde gelöscht */
  onDeleted: () => void;
}) {
  const t = useTranslations("QuickMark");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={card.title}>
      <button type="button" aria-label={t("back")} className="absolute inset-0 bg-night/75 backdrop-blur-[2px]" onClick={onClose} />
      <QuickMarkSheetBody card={card} returnTo={returnTo} onClose={onClose} onMarked={onMarked} onDeleted={onDeleted} binders={binders} binderId={binderId} onMoved={onMoved} />
    </div>,
    document.body,
  );
}
