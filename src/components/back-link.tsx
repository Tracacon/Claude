"use client";

import { useBack } from "@/lib/use-back";

/**
 * „← Zurück“ auf einzelnen Seiten: dieselbe Regel wie der Pfeil oben links (zur übergeordneten Seite).
 * `fallback` gilt, wenn man nicht von einer anderen App-Seite kam (z. B. über einen geteilten Link).
 */
export function BackLink({ fallback, label }: { fallback: string; label: string }) {
  const { goBack } = useBack();
  return (
    <button
      type="button"
      onClick={() => goBack(fallback)}
      className="inline-flex items-center gap-1.5 rounded-lg py-1 pr-2 text-sm font-semibold text-cream/80 hover:text-brand-ink"
    >
      <span aria-hidden className="text-lg leading-none">←</span>
      {label}
    </button>
  );
}
