"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Link, usePathname } from "@/i18n/navigation";
import { MarketIcon, PlusIcon, ScanIcon } from "./icons";

type ScanLabels = { scan: string; scanHint: string; page: string; pageHint: string };

/**
 * "+" wie bei Instagram: Beitrag oder Inserat erstellen, Karten zur Sammlung.
 * Mit Scanner (scan gesetzt) zusätzlich „Karten einscannen“ und „Binderseite scannen“.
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
  const pathname = usePathname();
  const mobileContext = pathname === "/" || pathname === "/marktplatz" || pathname === "/profil";
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={labels.create}
        className={mobileContext ? buttonClassName : `hidden sm:inline-flex ${buttonClassName}`}
      >
        <PlusIcon className="size-[26px]" />
      </button>
      {open &&
        createPortal(
        <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={labels.create}>
          <button type="button" aria-label={labels.close} className="absolute inset-0 bg-night/75" onClick={() => setOpen(false)} />
          <div className="relative w-full max-w-sm rounded-t-3xl border-[3px] border-ink bg-night-2 p-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:rounded-3xl">
            <div aria-hidden className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-tint/20 sm:hidden" />
            <p className="px-3 pb-2 text-center font-display font-semibold">{labels.create}</p>
            <Link href="/beitrag/neu" onClick={() => setOpen(false)} className="flex items-center gap-4 rounded-xl px-3 py-3 hover:bg-tint/5">
              <span className="flex size-11 items-center justify-center rounded-xl bg-brand/15 text-brand-ink"><PlusIcon /></span>
              <span>
                <span className="block font-semibold">{labels.post}</span>
                <span className="block text-sm text-cream/60">{labels.postHint}</span>
              </span>
            </Link>
            <Link href="/marktplatz/neu" onClick={() => setOpen(false)} className="flex items-center gap-4 rounded-xl px-3 py-3 hover:bg-tint/5">
              <span className="flex size-11 items-center justify-center rounded-xl bg-brand/15 text-brand-ink"><MarketIcon /></span>
              <span>
                <span className="block font-semibold">{labels.listing}</span>
                <span className="block text-sm text-cream/60">{labels.listingHint}</span>
              </span>
            </Link>
            <Link href="/marktplatz/neu?sammlung=1" onClick={() => setOpen(false)} className="flex items-center gap-4 rounded-xl px-3 py-3 hover:bg-tint/5">
              <span className="flex size-11 items-center justify-center rounded-xl bg-brand/15 text-xl text-brand-ink" aria-hidden>📁</span>
              <span>
                <span className="block font-semibold">{labels.collection}</span>
                <span className="block text-sm text-cream/60">{labels.collectionHint}</span>
              </span>
            </Link>
            {scan && (
              <>
                <Link href="/scannen" onClick={() => setOpen(false)} className="flex items-center gap-4 rounded-xl px-3 py-3 hover:bg-tint/5">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-brand/15 text-brand-ink"><ScanIcon /></span>
                  <span>
                    <span className="block font-semibold">{scan.scan}</span>
                    <span className="block text-sm text-cream/60">{scan.scanHint}</span>
                  </span>
                </Link>
                <Link href="/scannen?modus=seite" onClick={() => setOpen(false)} className="flex items-center gap-4 rounded-xl px-3 py-3 hover:bg-tint/5">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-brand/15 text-brand-ink">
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
          </div>
        </div>,
          document.body,
        )}
    </>
  );
}
