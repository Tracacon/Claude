"use client";

import { useRef, useState } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import { MarketIcon, PlusIcon, ScanIcon } from "./icons";
import { AreaIcon } from "./area-icons";

type ScanLabels = { scan: string; scanHint: string; page: string; pageHint: string };

/**
 * "+" wie bei Instagram: Jeder Eintrag führt direkt ans Ziel, ohne zweite Auswahlseite.
 * Beitrag, Inserat, dann Karten für die Sammlung: mit Scanner (scan gesetzt) einscannen oder Binderseite, immer auch von Hand.
 */
export function CreateMenu({
  labels,
  scan,
  buttonClassName = "rounded-lg p-1.5 text-cream hover:text-brand-ink",
}: {
  buttonClassName?: string;
  labels: { create: string; post: string; postHint: string; listing: string; listingHint: string; collection: string; collectionHint: string; close: string };
  scan?: ScanLabels | null;
}) {
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const close = () => dialogRef.current?.close();
  const pathname = usePathname();
  const mobileContext = pathname === "/" || pathname === "/marktplatz" || pathname === "/profil";
  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        onClick={() => {
          dialogRef.current?.showModal();
          setOpen(true);
          closeRef.current?.focus();
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={labels.create}
        className={mobileContext ? buttonClassName : `hidden md:inline-flex ${buttonClassName}`}
      >
        <PlusIcon className="size-[26px]" />
      </button>
      <dialog
        data-no-nav-gesture data-no-swipe
        ref={dialogRef}
        onClose={() => {
          setOpen(false);
          triggerRef.current?.focus();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
        aria-label={labels.create}
        className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto overscroll-contain bg-transparent p-0 text-cream backdrop:bg-black/55 md:inset-0 md:m-auto md:w-full md:max-w-sm"
      >
          <div className="relative w-full rounded-t-3xl border-2 border-ink bg-night-2 p-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] md:rounded-3xl">
            <div className="flex items-center justify-between gap-2 border-b border-line px-2 pb-1.5">
              <h2 className="text-xl font-extrabold">{labels.create}</h2>
              <button ref={closeRef} type="button" aria-label={labels.close} onClick={close} className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-tint/5"><AreaIcon name="close" /></button>
            </div>
            <Link href="/beitrag/neu" onClick={close} className="flex items-center gap-4 rounded-xl px-3 py-3 hover:bg-tint/5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand/15 text-brand-ink"><PlusIcon /></span>
              <span>
                <span className="block font-semibold">{labels.post}</span>
                <span className="block text-sm text-cream/60">{labels.postHint}</span>
              </span>
            </Link>
            <Link href="/marktplatz/neu?hand=1" onClick={close} className="flex items-center gap-4 rounded-xl px-3 py-3 hover:bg-tint/5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand/15 text-brand-ink"><MarketIcon /></span>
              <span>
                <span className="block font-semibold">{labels.listing}</span>
                <span className="block text-sm text-cream/60">{labels.listingHint}</span>
              </span>
            </Link>
            {scan && (
              <>
                <Link href="/scannen" onClick={close} className="flex items-center gap-4 rounded-xl px-3 py-3 hover:bg-tint/5">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand/15 text-brand-ink"><ScanIcon /></span>
                  <span>
                    <span className="block font-semibold">{scan.scan}</span>
                    <span className="block text-sm text-cream/60">{scan.scanHint}</span>
                  </span>
                </Link>
                <Link href="/scannen?modus=seite" onClick={close} className="flex items-center gap-4 rounded-xl px-3 py-3 hover:bg-tint/5">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand/15 text-brand-ink">
                    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <rect x="3" y="3" width="18" height="18" rx="2" />
                      <path d="M9 3v18M15 3v18M3 9h18M3 15h18" />
                    </svg>
                  </span>
                  <span>
                    <span className="block font-semibold">{scan.page}</span>
                    <span className="block text-sm text-cream/60">{scan.pageHint}</span>
                  </span>
                </Link>
              </>
            )}
            <Link href="/marktplatz/neu?sammlung=1&hand=1" onClick={close} className="flex items-center gap-4 rounded-xl px-3 py-3 hover:bg-tint/5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand/15 text-brand-ink"><AreaIcon name="cards" /></span>
              <span>
                <span className="block font-semibold">{labels.collection}</span>
                <span className="block text-sm text-cream/60">{labels.collectionHint}</span>
              </span>
            </Link>
          </div>
      </dialog>
    </>
  );
}
