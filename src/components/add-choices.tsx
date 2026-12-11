import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

type Href = string;

const ScanIcon = () => (
  <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
    <rect x="8.5" y="7" width="7" height="10" rx="1" />
  </svg>
);
const PageIcon = () => (
  <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <path d="M9 3v18M15 3v18M3 9h18M3 15h18" />
  </svg>
);
const PriceIcon = () => (
  <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" />
    <circle cx="7.5" cy="7.5" r="1.5" />
  </svg>
);
const PenIcon = () => (
  <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
  </svg>
);

/** Preis-Check: Karten scannen und Preise ansehen, ohne zu speichern */
export const PRICE_CHECK_HREF = "/scannen?modus=preis";

/** Adressen der drei Wege, Karten hinzuzufügen (Binder und Fach werden mitgegeben) */
export function addHrefs(opts: { binder?: string | null; pocket?: number | string | null; handQuery?: string }) {
  const q = new URLSearchParams();
  if (opts.binder) q.set("binder", opts.binder);
  if (opts.binder && opts.pocket !== null && opts.pocket !== undefined && opts.pocket !== "") q.set("fach", String(opts.pocket));
  const scan = `/scannen${q.size ? `?${q}` : ""}`;
  const page = `/scannen?${new URLSearchParams([...q.entries(), ["modus", "seite"]])}`;
  const hand = `/marktplatz/neu?${opts.handQuery ?? q.toString()}${(opts.handQuery ?? q.toString()) ? "&" : ""}hand=1`;
  return { scan, page, hand };
}

/**
 * Wie kommen Karten in die App? Scannen (laufend, z. B. mit Kartenrutsche), ganze Binder-Seite scannen
 * oder von Hand eintragen (wenn der Scanner eine Karte nicht erkennt, und für Slabs, Sealed, Konvolute).
 */
export function AddChoices({ hrefs, onPick, canScan = true }: { hrefs: { scan: Href; page: Href; hand: Href }; onPick?: () => void; canScan?: boolean }) {
  const t = useTranslations("AddCards");
  return (
    <div className="space-y-3">
      {/* Scannen für alle Mitglieder (Notschalter SCANNER_FUER_ALLE=0 schließt es für Mitglieder) */}
      {canScan && (
      <>
      <Link
        href={hrefs.scan}
        onClick={onPick}
        className="flex items-center gap-4 rounded-2xl border-[3px] border-ink bg-brand p-4 text-on-brand shadow-cta"
      >
        <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-ink text-brand"><ScanIcon /></span>
        <span className="min-w-0">
          <span className="block font-display text-xl font-bold uppercase">{t("scan")}</span>
          <span className="block text-sm">{t("scanHint")}</span>
        </span>
      </Link>
      <Link href={hrefs.page} onClick={onPick} className="flex items-center gap-4 rounded-2xl border-[3px] border-ink bg-night-2 p-4 hover:bg-tint/5">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-brand/20 text-brand-ink"><PageIcon /></span>
        <span className="min-w-0">
          <span className="block font-display text-lg font-bold uppercase">{t("page")}</span>
          <span className="block text-sm text-cream/70">{t("pageHint")}</span>
        </span>
      </Link>
      <Link href={PRICE_CHECK_HREF} onClick={onPick} className="flex items-center gap-4 rounded-2xl border-2 border-line p-3 hover:bg-tint/5">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl border-2 border-line text-cream/80"><PriceIcon /></span>
        <span className="min-w-0">
          <span className="block font-semibold">{t("price")}</span>
          <span className="block text-sm text-cream/60">{t("priceHint")}</span>
        </span>
      </Link>
      </>
      )}
      <Link href={hrefs.hand} onClick={onPick} className="flex items-center gap-4 rounded-2xl border-2 border-line p-3 hover:bg-tint/5">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl border-2 border-line text-cream/80"><PenIcon /></span>
        <span className="min-w-0">
          <span className="block font-semibold">{t("hand")}</span>
          <span className="block text-sm text-cream/60">{t("handHint")}</span>
        </span>
      </Link>
    </div>
  );
}
