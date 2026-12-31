"use client";

import { useLocale } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { AreaIcon } from "./area-icons";

/** Sprache wechseln, ohne Seite, Filter oder Sprungmarke zu verlieren */
function useLanguage() {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [pending, startTransition] = useTransition();

  const change = (next: string) =>
    startTransition(() => {
      const query = search.toString();
      router.replace(pathname + (query ? "?" + query : "") + window.location.hash, { locale: next, scroll: false });
    });
  return { locale, pending, change };
}

const NAMES: Record<string, string> = { de: "Deutsch", en: "English" };

/** Zeile „Sprache“ im Profilmenü: ein Tipp auf die gewünschte Sprache */
export function LanguageRow({ label }: { label: string }) {
  const { locale, pending, change } = useLanguage();
  return (
    <div role="group" aria-label={label} className="flex min-h-11 items-center gap-3 px-2.5 py-1.5 text-sm font-bold">
      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand/12 text-brand-ink"><AreaIcon name="globe" /></span>
      <span className="min-w-0 flex-1">{label}</span>
      <span className="flex gap-1.5">
        {routing.locales.map((l) => (
          <button key={l} type="button" lang={l} aria-pressed={l === locale} disabled={pending} onClick={() => l !== locale && change(l)} className={`min-h-11 rounded-lg border px-3 text-xs font-extrabold ${l === locale ? "border-brand-ink/60 bg-brand text-on-brand" : "border-line hover:bg-tint/5"}`}>
            {NAMES[l] ?? l.toUpperCase()}
          </button>
        ))}
      </span>
    </div>
  );
}

export function LanguageSwitch({ label }: { label: string }) {
  const { locale, pending, change } = useLanguage();
  return (
    <select
      aria-label={label}
      value={locale}
      disabled={pending}
      onChange={(e) => change(e.target.value)}
      className="rounded-lg border border-line bg-night-2 px-2 py-1.5 text-sm uppercase"
    >
      {routing.locales.map((l) => (
        <option key={l} value={l}>
          {l.toUpperCase()}
        </option>
      ))}
    </select>
  );
}
