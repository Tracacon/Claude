"use client";

import { useBack } from "@/lib/use-back";

/** Zurück-Pfeil oben links: zur übergeordneten Seite. Auf den Seiten der unteren Leiste wird er nicht gezeigt. */
export function BackButton({ label }: { label: string }) {
  const { canGoBack, goBack } = useBack();
  if (!canGoBack) return null;
  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => goBack()}
      className="-ml-2 grid size-10 shrink-0 place-items-center rounded-full text-cream hover:bg-tint/10 hover:text-brand-ink"
    >
      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M15 5l-7 7 7 7" />
      </svg>
    </button>
  );
}
