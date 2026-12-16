"use client";
/* eslint-disable @next/next/no-img-element -- Kartenbilder kommen direkt aus der Kartendatenbank */

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { CardScanner, type ScanApply } from "@/components/card-scanner";
import { findCardByCode } from "@/lib/actions/cards";
import { cardmarketListingLink } from "@/lib/cardmarket";
import type { CardHit } from "@/lib/marketplace";
import { setsForCode, suggestSetCodes } from "@/lib/set-codes";

/** Baut den gezielten Cardmarket-Suchlink inkl. Kartennummer (z. B. "Venusaur EX XY123"). */
export function cardHitCardmarketHref(hit: Pick<CardHit, "name" | "name_en" | "number">, locale: string): string | null {
  return (
    cardmarketListingLink(
      {
        tcg: "pokemon",
        kind: "single",
        cardName: hit.name,
        cardNameEn: hit.name_en,
        cardNumber: hit.number,
      },
      locale,
    )?.href ?? null
  );
}

/**
 * Wählt aus den Suchtreffern den zuletzt gewählten bzw. bereits gespeicherten Treffer.
 * Bei `allowFallback = false` (Bestandskarte mit unverändertem Kürzel/Nummer ohne bewusste Neuauswahl)
 * wird NIEMALS still auf einen fremden ersten Treffer zurückgefallen.
 */
export function pickCardHit(
  hits: CardHit[],
  preferredId?: string | null,
  options?: { allowFallback?: boolean },
): CardHit | null {
  if (hits.length === 0) return null;
  if (preferredId) {
    const clean = preferredId.replace(/^tcgdex:/, "");
    const exact = hits.find((h) => h.id === clean);
    if (exact) return exact;
    if (options?.allowFallback === false) return null;
  }
  return hits[0];
}

/**
 * Wert für das versteckte `card_id`-Feld:
 * - Sobald ein Treffer vorliegt, dessen ID.
 * - Solange die asynchrone Vorschau-Suche noch läuft oder fehlschlägt, bleibt bei unverändertem
 *   Set-Kürzel und unveränderter Nummer die bestehende `initialCardId` erhalten (schnelles Speichern
 *   umgeht den Schutz in `saveCardDetails` nicht).
 */
export function hiddenCardIdValue(opts: {
  foundId: string | null;
  selectedId: string | null;
  code: string;
  number: string;
  initialCode: string;
  initialNumber: string;
  initialCardId?: string;
}): string {
  if (opts.foundId) return opts.foundId;
  const sameInputs =
    opts.code.trim() === opts.initialCode.trim() &&
    opts.number.trim() === opts.initialNumber.trim();
  if (sameInputs) {
    if (opts.selectedId) return opts.selectedId;
    if (opts.initialCardId) return opts.initialCardId.replace(/^tcgdex:/, "");
  }
  return "";
}

/**
 * Felder "Set-Kürzel" und "Kartennummer" im Inserat-Formular.
 * Beim Kürzel helfen Vorschläge (auch über den Set-Namen). Bei Pokémon zeigt eine Vorschau die
 * gefundenen Karten (bei mehreren Treffern direkt wählbar) samt gut klickbarem Cardmarket-Link
 * inklusive Kartennummer.
 */
export function CardCodeFields({
  initialCode,
  initialNumber,
  initialCardId,
  lookup,
  canScan = false,
}: {
  initialCode: string;
  initialNumber: string;
  /** Bereits gespeicherte Karten-ID (z. B. aus card_ref ohne "tcgdex:"), um bei mehreren Treffern vorauszuwählen */
  initialCardId?: string;
  /** Karte in der Kartendatenbank nachschlagen (nur Pokémon) */
  lookup: boolean;
  canScan?: boolean;
}) {
  const t = useTranslations("Listing");
  const locale = useLocale();
  const [code, setCode] = useState(initialCode);
  const [number, setNumber] = useState(initialNumber);
  const [focus, setFocus] = useState(false);
  const [hits, setHits] = useState<CardHit[]>([]);
  const cleanInitialId = initialCardId ? initialCardId.replace(/^tcgdex:/, "") : null;
  const [selectedId, setSelectedId] = useState<string | null>(cleanInitialId);
  const [userPicked, setUserPicked] = useState(false);
  const [searched, setSearched] = useState(false);
  const [pending, startTransition] = useTransition();
  const last = useRef("");

  const knownSets = setsForCode(code);
  const suggestions = focus && code.trim() && knownSets.length === 0 ? suggestSetCodes(code) : [];
  const sameInitialInputs =
    code.trim() === initialCode.trim() && number.trim() === initialNumber.trim();
  const preserveExisting = Boolean(cleanInitialId && sameInitialInputs && !userPicked);
  const found = pickCardHit(hits, selectedId, { allowFallback: !preserveExisting });

  useEffect(() => {
    const c = code.trim();
    const n = number.trim();
    if (!lookup || !c || !n) {
      last.current = "";
      return;
    }
    const key = `${c}|${n}`;
    const timer = setTimeout(() => {
      last.current = key;
      startTransition(async () => {
        const r = await findCardByCode(c, n);
        if (last.current !== key) return; // inzwischen weitergetippt
        if ("error" in r) {
          setHits([]);
          setSearched(false);
          return;
        }
        setHits(r.hits);
        setSelectedId((prev) => {
          const matched = pickCardHit(r.hits, prev, { allowFallback: !preserveExisting });
          if (matched) return matched.id;
          // Bestandskarte mit unveränderten Eingaben: alte ID behalten, nicht auf Fremdtreffer umschalten
          return preserveExisting ? prev : null;
        });
        setSearched(true);
      });
    }, 400);
    return () => clearTimeout(timer);
  }, [code, number, lookup, preserveExisting]);

  /** Ergebnis des Scanners ins Formular übernehmen (Sprache und Variante liegen weiter unten im Formular) */
  function applyScan(r: ScanApply) {
    setCode(r.code);
    setNumber(r.number);
    setHits([]);
    setSelectedId(null);
    setUserPicked(true);
    setSearched(false);
    const form = document.getElementById("card_code")?.closest("form");
    for (const [field, value] of [["card_language", r.language], ["variant", r.variant]] as const) {
      const select = form?.querySelector<HTMLSelectElement>(`select[name="${field}"]`);
      if (select && value && [...select.options].some((o) => o.value === value)) select.value = value;
    }
  }

  const noEnter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") e.preventDefault();
  };

  const cmHref = found ? cardHitCardmarketHref(found, locale) : null;
  const submittedCardId = hiddenCardIdValue({
    foundId: found?.id ?? null,
    selectedId,
    code,
    number,
    initialCode,
    initialNumber,
    initialCardId,
  });

  return (
    <div className="space-y-2.5 sm:col-span-2">
      <input type="hidden" name="card_id" value={submittedCardId} />
      {lookup && canScan && <CardScanner onApply={applyScan} />}
      <div className="grid grid-cols-2 gap-4">
        <div className="relative">
          <label htmlFor="card_code" className="label">{t("cardCode")}</label>
          <input
            id="card_code"
            name="card_code"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setHits([]);
              setSelectedId(null);
              setUserPicked(false);
              setSearched(false);
            }}
            onFocus={() => setFocus(true)}
            onBlur={() => setTimeout(() => setFocus(false), 150)}
            onKeyDown={noEnter}
            placeholder={t("cardCodePlaceholder")}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={12}
            className="input"
            aria-describedby="card-code-hint"
          />
          {suggestions.length > 0 && (
            <ul className="absolute left-0 top-full z-20 mt-1 max-h-64 w-[min(18rem,calc(100vw-3rem))] overflow-y-auto rounded-xl border-2 border-ink bg-night-2 p-1 shadow-pop">
              {suggestions.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setCode(s.code);
                      setFocus(false);
                      document.getElementById("card_no")?.focus();
                    }}
                    className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-brand/10"
                  >
                    <span className="w-14 shrink-0 font-semibold text-brand-ink">{s.code}</span>
                    <span className="min-w-0 truncate">{s.name}</span>
                    <span className="ml-auto shrink-0 text-xs text-cream/50">{s.released.slice(0, 4)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <label htmlFor="card_no" className="label">{t("cardNo")}</label>
          <input
            id="card_no"
            name="card_no"
            value={number}
            onChange={(e) => {
              setNumber(e.target.value);
              setHits([]);
              setSelectedId(null);
              setUserPicked(false);
              setSearched(false);
            }}
            onKeyDown={noEnter}
            placeholder={t("cardNoPlaceholder")}
            autoComplete="off"
            maxLength={20}
            className="input"
          />
        </div>
      </div>

      <p id="card-code-hint" className="hint">
        {knownSets.length > 0 ? knownSets.map((s) => `${s.code} = ${s.name}`).join(" · ") : t("cardCodeHint")}
      </p>

      {lookup && (
        <div aria-live="polite" className="space-y-2">
          {pending && <p className="text-sm text-cream/60">{t("cardLooking")}</p>}
          {!pending && found && (
            <div className="space-y-2.5 rounded-xl border border-brand/60 bg-brand/10 p-3">
              <div className="flex items-center gap-3">
                {found.image ? (
                  <img src={found.image} alt="" width={44} height={62} className="h-[62px] w-11 shrink-0 rounded border border-ink/40 object-cover" />
                ) : (
                  <span className="h-[62px] w-11 shrink-0 rounded bg-night" />
                )}
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-semibold text-cream">{t("cardFound", { name: found.name })}</p>
                  <p className="text-xs text-cream/70">
                    {found.set} · {found.number}
                  </p>
                </div>
              </div>
              {cmHref && (
                <a
                  href={cmHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-brand/60 bg-night/75 px-3 py-2 text-sm font-bold text-brand-ink transition-colors hover:border-brand hover:bg-night"
                >
                  <span>{t("cardmarket")}</span>
                  <span aria-hidden>↗</span>
                </a>
              )}
              {hits.length > 1 && (
                <div className="space-y-1.5 border-t border-brand/25 pt-2">
                  <p className="text-xs font-semibold text-cream/75">{t("cardPickOther")}</p>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {hits.map((h) => {
                      const active = h.id === found.id;
                      return (
                        <button
                          key={h.id}
                          type="button"
                          onClick={() => {
                            setUserPicked(true);
                            setSelectedId(h.id);
                          }}
                          aria-pressed={active}
                          className={`flex min-h-11 items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left text-xs transition-colors ${
                            active
                              ? "border-brand bg-brand/20 font-bold text-cream"
                              : "border-line bg-night/60 text-cream/80 hover:border-brand/60"
                          }`}
                        >
                          {h.image ? (
                            <img src={h.image} alt="" width={24} height={34} className="h-[34px] w-6 shrink-0 rounded object-cover" />
                          ) : (
                            <span className="h-[34px] w-6 shrink-0 rounded bg-night-3" />
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate">{h.name}</span>
                            <span className="block truncate text-[11px] text-cream/60">{h.set} · {h.number}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
          {!pending && !found && hits.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-line bg-night/50 p-3">
              <p className="text-xs font-semibold text-cream/80">{t("cardPickOther")}</p>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {hits.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => {
                      setUserPicked(true);
                      setSelectedId(h.id);
                    }}
                    aria-pressed={false}
                    className="flex min-h-11 items-center gap-2 rounded-xl border border-line bg-night/70 px-2.5 py-1.5 text-left text-xs text-cream/85 transition-colors hover:border-brand/60"
                  >
                    {h.image ? (
                      <img src={h.image} alt="" width={24} height={34} className="h-[34px] w-6 shrink-0 rounded object-cover" />
                    ) : (
                      <span className="h-[34px] w-6 shrink-0 rounded bg-night-3" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{h.name}</span>
                      <span className="block truncate text-[11px] text-cream/60">{h.set} · {h.number}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {!pending && !found && hits.length === 0 && searched && <p className="text-sm text-cream/70">{t("cardNotFound")}</p>}
        </div>
      )}
    </div>
  );
}
