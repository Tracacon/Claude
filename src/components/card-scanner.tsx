"use client";
/* eslint-disable @next/next/no-img-element -- eigenes Foto (nur im Browser) und Kartenbilder aus der Kartendatenbank */

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { cardPrices, scanCard, type ScanError } from "@/lib/actions/cards";
import type { CardPrices } from "@/lib/card-prices-shared";
import { CardPriceBox } from "@/components/card-price-box";
import type { ScanHit, ScanMatch } from "@/lib/card-scan";
import { prepareScanImage } from "@/lib/image";

/** Sprachen, die der Scanner zur Auswahl anbietet (weitere über das Formular) */
const SCAN_LANGUAGES = ["de", "en", "ja", "ko", "zh"] as const;
/** Varianten zur schnellen Auswahl (alle weiteren im Formular unter „Weitere Angaben“) */
const SCAN_VARIANTS = ["normal", "reverse_holo", "holo"] as const;

export type ScanApply = {
  code: string;
  number: string;
  language: string | null;
  variant: string | null;
};

type View = { kind: "closed" } | { kind: "reading" } | { kind: "error"; code: ScanError } | { kind: "result"; match: ScanMatch };

/**
 * KI-Kartenscanner im Inserat-Formular: Foto machen, die App liest die Karte und sucht sie
 * in der Kartendatenbank. „Übernehmen“ trägt Kürzel, Nummer, Sprache und Variante ins Formular ein.
 */
export function CardScanner({ onApply, highlight = false }: { onApply: (r: ScanApply) => void; highlight?: boolean }) {
  const t = useTranslations("Scan");
  const tLang = useTranslations("CardLanguage");
  const tVariant = useTranslations("Variant");
  const locale = useLocale();
  const input = useRef<HTMLInputElement>(null);
  const [view, setView] = useState<View>({ kind: "closed" });
  const [photo, setPhoto] = useState<string | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const [picked, setPicked] = useState(0);
  const [language, setLanguage] = useState<string | null>(null);
  const [variant, setVariant] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  /** Geladene Cardmarket-Preise je Karte */
  const [prices, setPrices] = useState<Record<string, CardPrices | null>>({});

  // Preise der gewählten Karte nachladen
  const pickedId = view.kind === "result" ? view.match.hits[picked]?.id : undefined;
  useEffect(() => {
    if (!pickedId || pickedId in prices) return;
    let live = true;
    cardPrices(pickedId)
      .catch(() => null)
      .then((p) => live && setPrices((all) => ({ ...all, [pickedId]: p })));
    return () => {
      live = false;
    };
  }, [pickedId, prices]);

  // Vorschaubild wieder freigeben
  useEffect(() => () => void (photo && URL.revokeObjectURL(photo)), [photo]);

  const close = () => setView({ kind: "closed" });

  async function onFile(file: File | undefined) {
    if (!file) return;
    setView({ kind: "reading" });
    let blob: Blob;
    try {
      blob = await prepareScanImage(file);
    } catch {
      setView({ kind: "error", code: "scan_image_invalid" });
      return;
    }
    setPhoto(URL.createObjectURL(blob));
    const fd = new FormData();
    fd.set("photo", blob, "karte.jpg");
    startTransition(async () => {
      const r = await scanCard(fd).catch(() => ({ error: "scan_failed" as const, left: null }));
      if (r.left !== null) setLeft(r.left);
      if ("error" in r) {
        setView({ kind: "error", code: r.error });
        return;
      }
      setPicked(0);
      setLanguage(r.match.reading.language);
      setVariant(null);
      setView({ kind: "result", match: r.match });
    });
  }

  function retake() {
    if (input.current) input.current.value = "";
    input.current?.click();
  }

  const nameOf = (h: ScanHit) => (locale === "de" ? h.name : (h.name_en ?? h.name));

  function apply(match: ScanMatch) {
    const hit = match.hits[picked];
    const r = match.reading;
    const asian = r.language === "ja" || r.language === "ko" || r.language === "zh";
    onApply({
      code: hit?.code ?? (asian ? "" : (r.set_code ?? "")),
      number: hit?.number ?? (asian ? "" : (r.number ?? "")),
      language,
      variant,
    });
    close();
  }

  const chip = (on: boolean) =>
    `min-h-11 rounded-xl border-2 border-ink px-3 text-sm font-semibold ${on ? "bg-brand text-on-brand" : "bg-night-2 hover:bg-tint/5"}`;

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => onFile(e.target.files?.[0])}
        aria-label={t("button")}
      />
      <button
        type="button"
        onClick={retake}
        className={`flex w-full items-center gap-3 rounded-2xl border-[3px] border-ink p-3 text-left ${highlight ? "bg-brand text-on-brand shadow-cta" : "bg-night-2 hover:bg-tint/5"}`}
      >
        <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${highlight ? "bg-ink text-brand" : "bg-brand/20 text-brand-ink"}`} aria-hidden>
          <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
            <rect x="8.5" y="7" width="7" height="10" rx="1" />
          </svg>
        </span>
        <span className="min-w-0">
          <span className="block font-bold">{t("button")}</span>
          <span className={`block text-sm ${highlight ? "" : "text-cream/70"}`}>
            {left === null ? t("buttonHint") : t("left", { count: left })}
          </span>
        </span>
      </button>

      {view.kind !== "closed" && (
        <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={t("title")}>
          <button type="button" aria-label={t("close")} className="absolute inset-0 bg-night/75" onClick={close} />
          <div className="relative flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-3xl border-[3px] border-ink bg-night-2 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:rounded-3xl">
            <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-4">
              <p className="font-display text-xl font-bold uppercase">{t("title")}</p>
              <button type="button" onClick={close} className="rounded-lg px-2 py-1 text-cream/70 hover:bg-tint/5" aria-label={t("close")}>✕</button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-3" aria-live="polite">
              {view.kind === "reading" && (
                <div className="flex items-center gap-4 py-6">
                  {photo && <img src={photo} alt="" className="h-28 w-20 shrink-0 rounded-lg border-2 border-ink object-cover" />}
                  <p className="font-semibold">{t("reading")}</p>
                </div>
              )}

              {view.kind === "error" && (
                <div className="space-y-3 py-2">
                  <p className="font-semibold">{t(`error.${view.code}`)}</p>
                  {view.code === "scan_unreadable" && <p className="text-sm text-cream/70">{t("tips")}</p>}
                </div>
              )}

              {view.kind === "result" && renderResult()}
            </div>

            <div className="flex gap-2 border-t-2 border-ink px-4 pt-3">
              <button type="button" onClick={retake} className="btn btn-ghost">{t("retake")}</button>
              {view.kind === "result" ? (
                <button type="button" onClick={() => apply(view.match)} className="btn btn-primary flex-1">{t("apply")}</button>
              ) : (
                <button type="button" onClick={close} className="btn btn-ghost flex-1">{t("manual")}</button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );

  function renderResult() {
    if (view.kind !== "result") return null;
    const { reading, hits, sure } = view.match;
    const hit = hits[picked];
    const readText = [reading.name, reading.set_code, reading.number].filter(Boolean).join(" · ");
    return (
      <>
        <div className="flex items-start gap-3">
          {photo && <img src={photo} alt={t("yourPhoto")} className="h-40 w-28 shrink-0 rounded-xl border-[3px] border-ink object-cover shadow-pop" />}
          <div className="min-w-0 space-y-1.5">
            {hit ? (
              <>
                <span className={`inline-block rounded-lg border-2 px-2 py-0.5 text-xs font-bold ${sure ? "border-ok text-ok" : "border-sun bg-sun/20"}`}>
                  {sure ? t("sure") : t("check")}
                </span>
                <p className="font-display text-2xl font-bold uppercase leading-tight">{nameOf(hit)}</p>
                <p className="text-sm">{hit.set} · {hit.number}</p>
                <CardPriceBox compact prices={prices[hit.id] ?? null} name={hit.name_en ?? hit.name} variant={variant} language={language} />
              </>
            ) : (
              <p className="font-semibold">{t("noMatch")}</p>
            )}
            {readText && <p className="text-xs text-cream/60">{t("read", { text: readText })}</p>}
          </div>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-bold">{t("language")}</legend>
          <div className="flex flex-wrap gap-2">
            {SCAN_LANGUAGES.map((l) => (
              <button key={l} type="button" aria-pressed={language === l} onClick={() => setLanguage(l)} className={chip(language === l)}>
                {tLang(l)}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm font-bold">
            {t("variant")} <span className="font-normal text-cream/60">{t("variantHint")}</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {SCAN_VARIANTS.map((x) => (
              <button key={x} type="button" aria-pressed={variant === x} onClick={() => setVariant(variant === x ? null : x)} className={chip(variant === x)}>
                {tVariant(x)}
              </button>
            ))}
          </div>
        </fieldset>

        {hits.length > 1 && (
          <div className="space-y-2">
            <p className="text-sm font-bold">{t("others")}</p>
            <ul className="divide-y divide-line overflow-hidden rounded-xl border-2 border-ink">
              {hits.map((h, i) => (
                <li key={h.id}>
                  <button
                    type="button"
                    aria-pressed={i === picked}
                    onClick={() => setPicked(i)}
                    className={`flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left text-sm ${i === picked ? "bg-brand/20" : "hover:bg-tint/5"}`}
                  >
                    {h.image ? (
                      <img src={h.image} alt="" width={32} height={44} className="h-11 w-8 shrink-0 rounded object-cover" />
                    ) : (
                      <span className="h-11 w-8 shrink-0 rounded bg-night" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{nameOf(h)}</span>
                      <span className="block truncate text-cream/70">{h.set}</span>
                    </span>
                    <span className="shrink-0 whitespace-nowrap font-semibold">{h.number}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </>
    );
  }
}
