"use client";
/* eslint-disable @next/next/no-img-element -- eigene Scan-Fotos (Daten-Adressen) und Kartenbilder aus der Kartendatenbank */

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { FormError } from "@/components/form-error";
import { useRouter } from "@/i18n/navigation";
import { cardPricesMany, saveScannedCards } from "@/lib/actions/scan-save";
import { pricesFor, type CardPrices } from "@/lib/card-prices-shared";
import type { ScanHit } from "@/lib/card-scan";
import { CARD_LANGUAGES, CONDITIONS, VARIANTS } from "@/lib/marketplace";
import { MAX_SCAN_BATCH } from "@/lib/scan-binder-placement";
import type { MyBinder } from "@/lib/binders";
import { ScanSpeed } from "./scan-speed";
import { CardFinder } from "./card-finder";
import { QUICK_LANGUAGES, QUICK_VARIANTS, lastCondition, rememberCondition, type ScanItem, type ScanStack } from "./scan-types";

/**
 * Gescannte Karten prüfen und speichern: Binder wählen, Zustand (Pflicht) und Sprache für alle
 * oder je Karte setzen, unsichere Karten auswählen, nicht erkannte entfernen.
 */
export function ScanReview({
  stack,
  binders,
  onChange,
  onMore,
  onSaved,
  showSpeed = true,
  notice,
}: {
  stack: ScanStack;
  binders: MyBinder[];
  onChange: (s: ScanStack) => void;
  onMore: () => void;
  onSaved: () => void;
  /** Tempo-Messung zeigen (nur Team und Admins; Mitglieder brauchen sie nicht) */
  showSpeed?: boolean;
  /** Hinweis, warum der Scan vorzeitig endete (z. B. Guthaben leer) */
  notice?: string | null;
}) {
  const t = useTranslations("ScanMode");
  const tCond = useTranslations("Condition");
  const tLang = useTranslations("CardLanguage");
  const tVariant = useTranslations("Variant");
  const locale = useLocale();
  const format = useFormatter();
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [prices, setPrices] = useState<Record<string, CardPrices | null>>({});
  const [error, setError] = useState<string | undefined>();
  const [pending, startTransition] = useTransition();
  const [separateCopies, setSeparateCopies] = useState(false);
  /** Zustand vom letzten Mal übernommen: Hinweis zeigen, damit man ihn kurz prüft */
  const [preset, setPreset] = useState(false);
  /** Anzahl der gerade gespeicherten Karten, wenn nicht erkannte übrig geblieben sind */
  const [savedCount, setSavedCount] = useState(0);
  const [savedTarget, setSavedTarget] = useState<string | null>(null);
  const { items } = stack;

  const hitOf = (it: ScanItem): ScanHit | null => (it.picked >= 0 ? (it.hits[it.picked] ?? null) : null);
  const nameOf = (h: ScanHit) => (locale === "de" ? h.name : (h.name_en ?? h.name));

  // Preise der gefundenen Karten nachladen
  const ids = useMemo(() => [...new Set(items.map((it) => hitOf(it)?.id).filter((x): x is string => !!x))], [items]);
  const missing = ids.filter((id) => !(id in prices));
  const missingKey = missing.join(",");
  useEffect(() => {
    if (!missingKey) return;
    let live = true;
    cardPricesMany(missingKey.split(","))
      .catch(() => ({}) as Record<string, CardPrices | null>)
      .then((p) => live && setPrices((all) => ({ ...all, ...Object.fromEntries(missingKey.split(",").map((id) => [id, p[id] ?? null])) })));
    return () => {
      live = false;
    };
  }, [missingKey]);

  const update = (key: string, patch: Partial<ScanItem>) => onChange({ ...stack, items: items.map((it) => (it.key === key ? { ...it, ...patch } : it)) });
  const remove = (key: string) => onChange({ ...stack, items: items.filter((it) => it.key !== key) });
  const setAll = (patch: Partial<ScanItem>) => onChange({ ...stack, items: items.map((it) => ({ ...it, ...patch })) });

  /** Selbst gesuchte Karte übernehmen; die bisherigen Vorschläge bleiben zur Auswahl stehen */
  const choose = (it: ScanItem, hit: ScanHit) => update(it.key, { hits: [hit, ...it.hits.filter((h) => h.id !== hit.id)], picked: 0, sure: true });

  // Zustand vom letzten Mal vorschlagen
  const withoutCondition = items.some((it) => !it.condition);
  useEffect(() => {
    if (!withoutCondition) return;
    const last = lastCondition();
    if (!last) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- der gemerkte Zustand liegt nur im Browser
    setPreset(true);
    onChange({ ...stack, items: stack.items.map((it) => (it.condition ? it : { ...it, condition: last })) });
  }, [withoutCondition, stack, onChange]);

  const unknown = items.filter((it) => !hitOf(it));
  const known = items.filter((it) => hitOf(it));
  const noCondition = items.filter((it) => hitOf(it) && !it.condition);
  const allCondition = items.every((it) => it.condition === items[0]?.condition) ? (items[0]?.condition ?? "") : "";
  const allLanguage = items.every((it) => it.language === items[0]?.language) ? (items[0]?.language ?? "") : "";
  const allVariant = items.every((it) => it.variant === items[0]?.variant) ? (items[0]?.variant ?? "") : "";
  const count = known.reduce((n, it) => n + it.quantity, 0);
  const choosePlacement = !!stack.binder && known.some((it) => it.quantity > 1);
  const spread = choosePlacement && separateCopies;
  const spreadTooLarge = spread && count > MAX_SCAN_BATCH;

  const trendOf = (it: ScanItem) => {
    const h = hitOf(it);
    const p = h ? prices[h.id] : null;
    const set = p ? pricesFor(p, it.variant) : null;
    return set?.set.trend ?? null;
  };
  const total = items.reduce((sum, it) => sum + (trendOf(it) ?? 0) * it.quantity, 0);
  const eur = (v: number) => format.number(v, { style: "currency", currency: "EUR" });

  // Unsichere und nicht erkannte Karten nach oben
  const sorted = [...items].sort((a, b) => {
    const rank = (it: ScanItem) => (!hitOf(it) ? 0 : !it.sure ? 1 : 2);
    return rank(a) - rank(b) || (a.pocket ?? 0) - (b.pocket ?? 0);
  });

  function save() {
    setError(undefined);
    startTransition(async () => {
      const r = await saveScannedCards({
        binder: stack.binder,
        separateCopies: spread,
        // Nicht erkannte Karten halten die anderen nicht auf: Sie bleiben in der Liste
        cards: known.map((it) => ({
          id: hitOf(it)!.id,
          language: it.language as never,
          variant: it.variant as never,
          condition: it.condition as never,
          quantity: it.quantity,
          pocket: it.pocket,
          learn: it.learn ?? null,
        })),
      }).catch(() => ({ error: "generic" }) as const);
      if ("error" in r) {
        setError(r.error);
        return;
      }
      if (unknown.length > 0) {
        setSavedCount(r.count);
        setSavedTarget(r.target);
        setOpen(null);
        onChange({ ...stack, items: unknown });
        window.scrollTo({ top: 0 });
        return;
      }
      onSaved();
      router.replace(r.target);
    });
  }

  const select = "input py-2 text-sm";

  return (
    <div className="mx-auto max-w-lg space-y-4 pb-40">
      <h1 className="text-2xl font-bold">{t("reviewTitle", { count: items.length })}</h1>
      {notice && <p role="alert" className="error">{notice}</p>}
      {savedCount > 0 && unknown.length > 0 && (
        <p role="status" className="rounded-xl border-2 border-ok bg-ok/10 p-3 font-semibold">{t("savedSome", { count: savedCount, left: unknown.length })}</p>
      )}

      <div className="card space-y-3">
        <div>
          <label htmlFor="scan-binder" className="label">{t("binder")}</label>
          <select
            id="scan-binder"
            value={stack.binder ?? ""}
            onChange={(e) => onChange({ ...stack, binder: e.target.value || null })}
            className="input"
          >
            <option value="">{t("noBinder")}</option>
            {binders.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
        {choosePlacement && (
          <div>
            <label htmlFor="scan-binder-placement" className="label">{t("binderPlacement")}</label>
            <select id="scan-binder-placement" className={select} value={separateCopies ? "separate" : "stack"}
              onChange={(e) => setSeparateCopies(e.target.value === "separate")}>
              <option value="stack">{t("binderStack")}</option>
              <option value="separate">{t("binderSeparate")}</option>
            </select>
            <p className="hint mt-1">{spread ? t("binderSeparateHint") : t("binderStackHint")}</p>
            {spreadTooLarge && <p className="error mt-1" role="alert">{t("binderSpreadLimit", { max: MAX_SCAN_BATCH })}</p>}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="scan-all-condition" className="label">{t("allCondition")}</label>
            <select id="scan-all-condition" value={allCondition} onChange={(e) => {
              if (!e.target.value) return;
              rememberCondition(e.target.value);
              setPreset(false);
              setAll({ condition: e.target.value });
            }} className={select}>
              <option value="">{t("choose")}</option>
              {CONDITIONS.map((c) => <option key={c} value={c}>{tCond(c)}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="scan-all-language" className="label">{t("allLanguage")}</label>
            <select id="scan-all-language" value={allLanguage} onChange={(e) => e.target.value && setAll({ language: e.target.value })} className={select}>
              <option value="">{t("mixed")}</option>
              {QUICK_LANGUAGES.map((l) => <option key={l} value={l}>{tLang(l)}</option>)}
            </select>
          </div>
          <div className="col-span-2">
            <label htmlFor="scan-all-variant" className="label">{t("allVariant")}</label>
            <select id="scan-all-variant" value={allVariant} onChange={(e) => e.target.value && setAll({ variant: e.target.value })} className={select}>
              <option value="">{t("mixed")}</option>
              {VARIANTS.map((v) => <option key={v} value={v}>{tVariant(v)}</option>)}
            </select>
          </div>
          {preset && <p className="hint col-span-2">{t("conditionPreset")}</p>}
        </div>
      </div>

      {stack.mode === "page" && items.some((it) => it.pocket !== null) && <PageGrid items={items} hitOf={hitOf} onOpen={setOpen} t={t} />}

      {items.length === 0 ? (
        <p className="text-cream/70">{t("empty")}</p>
      ) : (
        <ul className="divide-y divide-line panel overflow-hidden">
          {sorted.map((it) => {
            const h = hitOf(it);
            const isOpen = open === it.key;
            const trend = trendOf(it);
            return (
              <RemovableRow
                key={it.key}
                id={`scan-${it.key}`}
                className={!h ? "bg-danger/10" : !it.sure ? "bg-sun/15" : ""}
                name={h ? nameOf(h) : t("unknown")}
                onRemove={() => {
                  if (open === it.key) setOpen(null);
                  remove(it.key);
                }}
              >
                <button type="button" onClick={() => setOpen(isOpen ? null : it.key)} aria-expanded={isOpen} className="flex min-h-16 w-full items-center gap-3 py-2 pl-3 pr-12 text-left">
                  {h?.image ? (
                    <img src={h.image} alt="" className="h-14 w-10 shrink-0 rounded border-2 border-ink object-cover" />
                  ) : it.thumb ? (
                    <img src={it.thumb} alt="" className="h-14 w-10 shrink-0 rounded border-2 border-ink object-cover" />
                  ) : (
                    <span className="h-14 w-10 shrink-0 rounded border-2 border-ink bg-night" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">
                      {it.pocket !== null && <span className="text-cream/60">{t("pocketShort", { n: (it.pocket % 9) + 1 })} · </span>}
                      {h ? nameOf(h) : t("unknown")}
                      {it.quantity > 1 && <span> × {it.quantity}</span>}
                    </span>
                    <span className="block truncate text-sm text-cream/70">
                      {h
                        ? [h.code ?? h.set, h.number, it.language && tLang(it.language as never), it.variant && tVariant(it.variant as never), it.condition ? tCond(it.condition as never) : null].filter(Boolean).join(" · ")
                        : t("unknownHint", { text: [it.reading?.name, it.reading?.number].filter(Boolean).join(" ") || "–" })}
                    </span>
                    {h && !it.condition && <span className="block text-xs font-bold text-danger">{t("needsCondition")}</span>}
                    {h && !it.sure && <span className="block text-xs font-bold">{t("check")}</span>}
                  </span>
                  {trend !== null && <span className="shrink-0 text-sm font-bold">{eur(trend)}</span>}
                </button>
                {h && (
                  <div className="flex flex-wrap gap-1.5 px-3 pb-2.5 pl-16" role="group" aria-label={`${t("variant")}: ${nameOf(h)}`}>
                    {QUICK_VARIANTS.map((v) => {
                      const on = it.variant === v;
                      return (
                        <button
                          key={v}
                          type="button"
                          aria-pressed={on}
                          onClick={() => update(it.key, { variant: v })}
                          className={`min-h-9 rounded-full border-2 px-3 text-xs font-bold ${on ? "border-ink bg-brand text-on-brand" : "border-line text-cream/80"}`}
                        >
                          {tVariant(v)}
                        </button>
                      );
                    })}
                    {it.variant && !(QUICK_VARIANTS as readonly string[]).includes(it.variant) && (
                      <span className="flex min-h-9 items-center rounded-full border-2 border-ink bg-brand px-3 text-xs font-bold text-on-brand">{tVariant(it.variant as never)}</span>
                    )}
                  </div>
                )}

                {/* Nicht sicher: die möglichen Ausgaben gleich mit Bild zeigen, ein Tippen bestätigt */}
                {it.hits.length > 1 && !it.sure && (
                  <div className="px-3 pb-3">
                    <HitPicker label={t("whichCard")} hits={it.hits} picked={it.picked} nameOf={nameOf} onPick={(i) => update(it.key, { picked: i, sure: true })} />
                  </div>
                )}

                {/* Nicht erkannt: gleich hier selbst suchen */}
                {!h && (
                  <div className="px-3 pb-3">
                    <CardFinder start={[it.reading?.name, it.reading?.number].filter(Boolean).join(" ")} nameOf={nameOf} onPick={(hit) => choose(it, hit)} />
                  </div>
                )}

                {isOpen && (
                  <div className="space-y-3 border-t border-line px-3 pb-4 pt-3">
                    {it.hits.length > 1 && it.sure && (
                      <HitPicker label={t("whichCard")} hits={it.hits} picked={it.picked} nameOf={nameOf} onPick={(i) => update(it.key, { picked: i, sure: true })} />
                    )}
                    {h && (
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label htmlFor={`cond-${it.key}`} className="label">{t("condition")}</label>
                          <select id={`cond-${it.key}`} value={it.condition ?? ""} onChange={(e) => update(it.key, { condition: e.target.value || null })} className={select}>
                            <option value="">{t("choose")}</option>
                            {CONDITIONS.map((c) => <option key={c} value={c}>{tCond(c)}</option>)}
                          </select>
                        </div>
                        <div>
                          <label htmlFor={`lang-${it.key}`} className="label">{t("language")}</label>
                          <select id={`lang-${it.key}`} value={it.language ?? ""} onChange={(e) => update(it.key, { language: e.target.value || null })} className={select}>
                            <option value="">–</option>
                            {CARD_LANGUAGES.map((l) => <option key={l} value={l}>{tLang(l)}</option>)}
                          </select>
                        </div>
                        <div>
                          <label htmlFor={`var-${it.key}`} className="label">{t("variant")}</label>
                          <select id={`var-${it.key}`} value={it.variant ?? ""} onChange={(e) => update(it.key, { variant: e.target.value || null })} className={select}>
                            <option value="">–</option>
                            {VARIANTS.map((v) => <option key={v} value={v}>{tVariant(v)}</option>)}
                          </select>
                        </div>
                        <div>
                          <span className="label" id={`qty-${it.key}`}>{t("quantity")}</span>
                          <div className="flex items-center gap-2" role="group" aria-labelledby={`qty-${it.key}`}>
                            <button type="button" className="btn-ghost size-11 p-0" aria-label="−" onClick={() => update(it.key, { quantity: Math.max(1, it.quantity - 1) })}>−</button>
                            <span className="w-8 text-center font-bold">{it.quantity}</span>
                            <button type="button" className="btn-ghost size-11 p-0" aria-label="+" onClick={() => update(it.key, { quantity: Math.min(999, it.quantity + 1) })}>+</button>
                          </div>
                        </div>
                      </div>
                    )}
                    {h && (
                      <details>
                        <summary className="link flex min-h-11 cursor-pointer items-center text-sm">{t("wrongCard")}</summary>
                        <CardFinder start="" nameOf={nameOf} onPick={(hit) => choose(it, hit)} />
                      </details>
                    )}
                  </div>
                )}
              </RemovableRow>
            );
          })}
        </ul>
      )}

      {showSpeed && <ScanSpeed items={items} locale={locale} />}

      {/* Feste Leiste unten: Hinweise, Gesamtwert, Speichern */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t-[3px] border-ink bg-night-2 px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3">
        <div className="mx-auto max-w-lg space-y-2">
          {unknown.length > 0 && <p className="text-sm font-semibold">{t("unknownLeft", { count: unknown.length })}</p>}
          {noCondition.length > 0 && <p className="text-sm font-semibold text-danger">{t("conditionLeft", { count: noCondition.length })}</p>}
          {total > 0 && <p className="text-sm">{t("total", { value: eur(total) })}</p>}
          <FormError code={error} />
          <div className="flex gap-2">
            <button type="button" onClick={onMore} className="btn btn-ghost">{t(stack.mode === "page" ? "nextPage" : "more")}</button>
            {savedTarget && known.length === 0 ? (
              <button type="button" onClick={() => { onSaved(); router.replace(savedTarget); }} className="btn btn-primary flex-1">
                {t(unknown.length > 0 ? "leaveRest" : "finish")}
              </button>
            ) : (
            <button
              type="button"
              onClick={save}
              disabled={pending || known.length === 0 || noCondition.length > 0 || spreadTooLarge}
              className="btn btn-primary flex-1"
            >
              {pending ? t("saving") : t("save", { count })}
            </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Ab dieser Strecke (Bildpunkte) gilt ein seitliches Wischen über eine Karte als „entfernen“ */
const REMOVE_SWIPE = 70;

/**
 * Eine gescannte Karte in der Liste, die man entfernen kann: über das X oben rechts oder durch seitliches Wischen
 * (nach rechts oder links). Beides fragt erst nach („Karte entfernen?“), entfernt wird erst nach Bestätigung.
 */
export function RemovableRow({ id, className, name, onRemove, children }: { id: string; className: string; name: string; onRemove: () => void; children: ReactNode }) {
  const t = useTranslations("ScanMode");
  const [asking, setAsking] = useState(false);
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number; horizontal: boolean | null } | null>(null);

  function onTouchStart(e: React.TouchEvent) {
    if (asking || e.touches.length !== 1) return;
    start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, horizontal: null };
  }
  function onTouchMove(e: React.TouchEvent) {
    const s = start.current;
    if (!s) return;
    const mx = e.touches[0].clientX - s.x;
    const my = e.touches[0].clientY - s.y;
    // Erst entscheiden, ob seitlich gewischt oder hoch/runter gescrollt wird
    if (s.horizontal === null) {
      if (Math.abs(mx) < 10 && Math.abs(my) < 10) return;
      s.horizontal = Math.abs(mx) > Math.abs(my);
    }
    if (s.horizontal) setDx(Math.max(-120, Math.min(120, mx)));
  }
  function onTouchEnd() {
    const s = start.current;
    start.current = null;
    if (s?.horizontal && Math.abs(dx) >= REMOVE_SWIPE) setAsking(true);
    setDx(0);
  }

  return (
    <li
      id={id}
      data-no-swipe
      data-no-nav-gesture
      className={`relative overflow-hidden ${className}`}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
      style={{ touchAction: "pan-y" }}
    >
      {/* Beim Wischen erscheint dahinter rot „Entfernen“ */}
      {dx !== 0 && (
        <div aria-hidden className={`absolute inset-0 flex items-center bg-danger px-5 text-sm font-bold text-white ${dx > 0 ? "justify-start" : "justify-end"}`}>
          {t("remove")}
        </div>
      )}
      <div className={`relative bg-inherit ${dx === 0 ? "transition-transform" : ""}`} style={{ transform: dx ? `translateX(${dx}px)` : undefined, background: dx ? "var(--color-night-2)" : undefined }}>
        {children}
        <button
          type="button"
          onClick={() => setAsking(true)}
          aria-label={t("removeCard", { name })}
          className="absolute right-1 top-1 grid size-11 place-items-center rounded-full text-cream/70 hover:bg-tint/10 hover:text-danger"
        >
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      {asking && (
        <div role="alertdialog" aria-label={t("removeAsk", { name })} className="flex flex-wrap items-center gap-2 border-t border-line bg-danger/10 px-3 py-2.5">
          <span className="min-w-0 flex-1 text-sm font-semibold">{t("removeAsk", { name })}</span>
          <button type="button" onClick={() => setAsking(false)} className="btn btn-ghost min-h-11 px-3 py-1.5 text-sm">{t("removeCancel")}</button>
          <button type="button" onClick={onRemove} className="btn min-h-11 border-ink bg-danger px-3 py-1.5 text-sm text-white">{t("remove")}</button>
        </div>
      )}
    </li>
  );
}

/** Binder-Seite: die 9 Fächer auf einen Blick */
function PageGrid({
  items,
  hitOf,
  onOpen,
  t,
}: {
  items: ScanItem[];
  hitOf: (it: ScanItem) => ScanHit | null;
  onOpen: (key: string) => void;
  t: ReturnType<typeof useTranslations<"ScanMode">>;
}) {
  const pages = [...new Set(items.filter((it) => it.pocket !== null).map((it) => Math.floor(it.pocket! / 9)))].sort((a, b) => a - b);
  return (
    <div className="space-y-3">
      {pages.map((page) => (
        <section key={page} className="space-y-2">
          <p className="text-sm font-bold">{t("pageLabel", { page: page + 1 })}</p>
          <ol className="grid grid-cols-3 gap-2">
            {Array.from({ length: 9 }, (_, i) => {
              const it = items.find((x) => x.pocket === page * 9 + i);
              const h = it ? hitOf(it) : null;
              return (
                <li key={i}>
                  {it ? (
                    <button
                      type="button"
                      onClick={() => {
                        onOpen(it.key);
                        document.getElementById(`scan-${it.key}`)?.scrollIntoView({ block: "center" });
                      }}
                      className={`relative block aspect-[63/88] w-full overflow-hidden rounded-lg border-[3px] ${!h ? "border-danger" : !it.sure || !it.condition ? "border-sun" : "border-ok"}`}
                      aria-label={t("pocketShort", { n: i + 1 })}
                    >
                      <img src={h?.image ?? it.thumb ?? ""} alt="" className="h-full w-full object-cover" />
                      <span className="absolute left-1 top-1 rounded bg-night/80 px-1 text-xs font-bold">{i + 1}</span>
                    </button>
                  ) : (
                    <span className="flex aspect-[63/88] items-center justify-center rounded-lg border-2 border-dashed border-line text-xs text-cream/50">
                      {t("pocketEmpty", { n: i + 1 })}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}

/** Mögliche Karten mit Bild zum Antippen (statt einer Textliste): Ausgaben unterscheiden sich oft nur im Bild */
export function HitPicker({ label, hits, picked, nameOf, onPick }: {
  label: string;
  hits: ScanHit[];
  picked: number;
  nameOf: (h: ScanHit) => string;
  onPick: (index: number) => void;
}) {
  return (
    <div role="group" aria-label={label} data-no-swipe>
      <p className="label">{label}</p>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {hits.map((x, i) => {
          const on = i === picked;
          return (
            <li key={x.id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onPick(i)}
                className={`flex w-full flex-col items-stretch gap-1 rounded-lg border-2 p-1 text-left ${on ? "border-brand bg-brand/10" : "border-line"}`}
              >
                {x.image ? (
                  <img src={x.image} alt="" loading="lazy" className="aspect-[63/88] w-full rounded object-cover" />
                ) : (
                  <span className="flex aspect-[63/88] w-full items-center justify-center rounded bg-night text-xs text-cream/60">{x.number}</span>
                )}
                <span className="truncate text-xs font-bold">{nameOf(x)}</span>
                <span className="truncate text-[11px] text-cream/70">{[x.code ?? x.set, x.number].filter(Boolean).join(" · ")}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
