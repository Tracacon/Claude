"use client";
/* eslint-disable @next/next/no-img-element -- Bilder kommen direkt aus Supabase Storage */

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { CardLikeButton } from "@/components/card-like-button";
import { FormError } from "@/components/form-error";
import { OfferIcon } from "@/components/offer-icon";
import { Link, useRouter } from "@/i18n/navigation";
import { moveToPocket } from "@/lib/actions/binders";
import {
  BINDER_COLOR_STYLES,
  COLLECTION_MARKS,
  matchesMark,
  POCKETS_PER_PAGE,
  type BinderColor,
  type BinderEffect,
  type CollectionMark,
} from "@/lib/binder-shared";
import {
  clampBinderPage,
  pageForPocket,
  readSavedBinderPage,
  writeSavedBinderPage,
} from "@/lib/binder-page-state";
import { AddToBinderSheet, type PickCard } from "./add-to-binder-sheet";
import { QuickMarkSheet } from "./quick-mark-sheet";

export type PocketCard = {
  id: string;
  title: string;
  /** Vorderseite (erstes Foto) */
  front: string | null;
  pocket: number;
  quantity: number;
  /** Markierung für den Marktplatz, null = nur Sammlung */
  mark: "trade" | "sell" | "sell_or_trade" | "gift" | null;
  /** Gespeichertes Angebot und Preis (für das Schnell-Markieren) */
  offer: string;
  price_cents: number | null;
  negotiable: boolean;
  /** Reiner Schätz-/Markt-Fallback ohne aktiven Inseratspreis (für sofortige Anzeige beim Umschalten) */
  fallback_value_cents?: number | null;
  fallback_value_source?: "estimated" | "cardmarket" | null;
};


/**
 * Aufgeschlagener Sammelkartenbinder: Seiten mit 3 × 3 Fächern zum Durchblättern.
 * Handy: eine Seite, wischen. Breiter Bildschirm: Doppelseite wie ein echter Binder.
 * Eigentümer können Karten umsortieren (gedrückt halten und mit dem Finger ziehen, oder
 * im Modus „Umsortieren“ antippen) und über das
 * Plus in leeren Fächern neue oder vorhandene Karten genau dort einsortieren.
 */
export function BinderView({
  cards: initial,
  color,
  effect = "none",
  sortable,
  binderId,
  pickable = [],
  returnTo,
  likes = {},
  ownerId,
  loggedIn = false,
  own = false,
  canScan = false,
}: {
  cards: PocketCard[];
  color: BinderColor;
  effect?: BinderEffect;
  /** Eigener Binder: Umsortieren und Hinzufügen erlaubt */
  sortable: boolean;
  binderId?: string;
  /** Eigene Karten aus anderen Bindern oder ohne Binder */
  pickable?: PickCard[];
  /** Adresse dieses Binders (Rücksprung nach dem Ergänzen einer Karte) */
  returnTo?: string;
  /** Herzen je Karte (Anzahl und ob ich selbst eins gegeben habe) */
  likes?: Record<string, { count: number; liked: boolean }>;
  /** Wem der Binder gehört (für die Benachrichtigung beim Herz) */
  ownerId?: string;
  /** Angemeldet? Sonst führt das Herz zur Anmeldung */
  loggedIn?: boolean;
  /** Eigener Binder: Herzen nur anzeigen, nicht geben */
  own?: boolean;
  /** Kartenscanner im „Karte hinzufügen“-Fenster (alle Mitglieder, außer der Notschalter ist an) */
  canScan?: boolean;
}) {
  const t = useTranslations("Binder");
  const tOffer = useTranslations("Offer");
  const router = useRouter();
  const [cards, setCards] = useState(initial);
  const [error, setError] = useState<string | undefined>();
  const [pending, startTransition] = useTransition();
  const scroller = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const [perView, setPerView] = useState(1);
  const pageStorageKey = returnTo || (binderId ? `binder:${binderId}` : "binder");
  const restoredForKey = useRef<string | null>(null);
  /** Offenes Auswahlfenster: Fach (ab 0) oder null = nächste freie Fächer */
  const [sheet, setSheet] = useState<{ pocket: number | null } | null>(null);
  /** Schnell-Markieren-Fenster für eine Karte (ID, live aus `cards` abgeleitet statt Kopie) */
  const [quickId, setQuickId] = useState<string | null>(null);
  const quick = quickId ? (cards.find((x) => x.id === quickId) ?? null) : null;
  const canAdd = sortable && Boolean(binderId);
  const tC = useTranslations("Collection");
  /** Hervorheben: passende Karten bleiben hell, die anderen werden abgedunkelt */
  const [highlight, setHighlight] = useState<CollectionMark>("alle");

  // --- Ziehen mit dem Finger (gedrückt halten) bzw. der Maus -------------------
  const pocketEls = useRef(new Map<number, HTMLElement>());
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; target: number | null } | null>(null);
  const dragRef = useRef(drag);
  const press = useRef<{ id: string; x: number; y: number; mouse: boolean; timer: number | null } | null>(null);
  const suppressClick = useRef(false);
  const edgeTimer = useRef<number | null>(null);
  /** Finger am Rand: gleich wird umgeblättert (für den leuchtenden Pfeil) */
  const [edge, setEdge] = useState<-1 | 0 | 1>(0);
  const dropRef = useRef<(id: string, pocket: number) => void>(() => {});

  // Neue Daten vom Server (nach dem Umsortieren) übernehmen
  const [prevInitial, setPrevInitial] = useState(initial);
  if (initial !== prevInitial) {
    setPrevInitial(initial);
    setCards(initial);
  }

  const c = BINDER_COLOR_STYLES[color] ?? BINDER_COLOR_STYLES.night;
  const last = cards.reduce((m, x) => Math.max(m, x.pocket), -1);
  // Seiten bis zur letzten Karte; beim Sortieren eine leere Seite mehr; immer gerade Anzahl (Doppelseiten)
  let pageCount = Math.max(1, Math.floor(last / POCKETS_PER_PAGE) + 1 + (drag ? 1 : 0));
  if (pageCount % 2 === 1) pageCount += 1;

  const byPocket = useMemo(() => new Map(cards.map((x) => [x.pocket, x])), [cards]);

  // Aktuelle Seite aus der Scrollposition + gespeicherte Seite beim Rücksprung wiederherstellen
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measureWidth = () => {
      const first = el.firstElementChild as HTMLElement | null;
      return first?.offsetWidth || el.clientWidth;
    };
    let rafId: number | null = null;
    if (restoredForKey.current !== pageStorageKey) {
      const w = measureWidth();
      if (w > 0) {
        restoredForKey.current = pageStorageKey;
        const pv = Math.max(1, Math.round(el.clientWidth / w));
        const saved = readSavedBinderPage(pageStorageKey, window.location.search);
        if (saved !== null) {
          const clamped = clampBinderPage(saved, pageCount, pv);
          el.scrollLeft = clamped * w;
          setPerView(pv);
          setPage(clamped);
          // Nach dem ersten Layout-Frame absichern (scroll-snap / BFCache)
          rafId = window.requestAnimationFrame(() => {
            const w2 = measureWidth();
            if (w2 > 0 && Math.abs(el.scrollLeft - clamped * w2) > 2) {
              el.scrollLeft = clamped * w2;
            }
          });
        }
      }
    }
    const update = () => {
      const w = measureWidth();
      const pv = Math.max(1, Math.round(el.clientWidth / (w || 1)));
      const nextPage = w > 0 ? clampBinderPage(Math.round(el.scrollLeft / w), pageCount, pv) : 0;
      setPerView(pv);
      setPage(nextPage);
      writeSavedBinderPage(pageStorageKey, nextPage);
    };
    const onResize = () => {
      const w = measureWidth();
      setPerView(Math.max(1, Math.round(el.clientWidth / (w || 1))));
    };
    onResize();
    el.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      el.removeEventListener("scroll", update);
      window.removeEventListener("resize", onResize);
    };
  }, [pageCount, pageStorageKey]);

  const go = (dir: 1 | -1) => {
    const el = scroller.current;
    if (!el) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * el.clientWidth, behavior: reduceMotion ? "auto" : "smooth" });
  };

  function goToPage(index: number) {
    const el = scroller.current;
    const first = el?.firstElementChild as HTMLElement | null | undefined;
    if (!el || !first?.offsetWidth) return;
    el.scrollTo({ left: clampBinderPage(index, pageCount, perView) * first.offsetWidth });
  }

  /** Karte in ein Fach legen; liegt dort eine Karte, tauschen beide den Platz */
  function dropCard(cardId: string, pocket: number) {
    const card = cards.find((x) => x.id === cardId);
    if (!card || card.pocket === pocket) return;
    const before = cards;
    const other = byPocket.get(pocket);
    setCards(cards.map((x) => (x.id === card.id ? { ...x, pocket } : other && x.id === other.id ? { ...x, pocket: card.pocket } : x)));
    setError(undefined);
    startTransition(async () => {
      const r = await moveToPocket(card.id, pocket);
      if (r.error) {
        setCards(before);
        setError(r.error);
      } else router.refresh();
    });
  }

  /** Fach unter dem Finger, mit Toleranz: auch knapp daneben zählt, das nächste Fach gewinnt */
  const findTarget = useCallback((x: number, y: number) => {
    let best: number | null = null;
    let bestDist = Infinity;
    for (const [pocket, el] of pocketEls.current) {
      const r = el.getBoundingClientRect();
      if (r.width === 0) continue;
      const tolX = r.width * 0.4;
      const tolY = r.height * 0.3;
      if (x < r.left - tolX || x > r.right + tolX || y < r.top - tolY || y > r.bottom + tolY) continue;
      const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
      if (d < bestDist) {
        bestDist = d;
        best = pocket;
      }
    }
    return best;
  }, []);

  const setDragState = useCallback((d: typeof drag) => {
    dragRef.current = d;
    setDrag(d);
  }, []);

  function startPress(e: React.PointerEvent, card: PocketCard) {
    if (!sortable || pending || e.button > 0) return;
    const mouse = e.pointerType === "mouse";
    const p = { id: card.id, x: e.clientX, y: e.clientY, mouse, timer: null as number | null };
    if (!mouse) {
      // Finger: kurz gedrückt halten, dann geht es los
      p.timer = window.setTimeout(() => {
        if (press.current !== p) return;
        navigator.vibrate?.(15);
        setDragState({ id: card.id, x: p.x, y: p.y, target: card.pocket });
      }, 280);
    }
    press.current = p;
  }

  // Neueste Fassung von dropCard für die Listener (die nur einmal angemeldet werden)
  useEffect(() => {
    dropRef.current = dropCard;
  });

  // Bewegen, Loslassen und Umblättern am Rand während des Ziehens
  useEffect(() => {
    if (!sortable) return;
    let edgeDir = 0;
    const stopEdge = () => {
      if (edgeTimer.current) window.clearTimeout(edgeTimer.current);
      edgeTimer.current = null;
      edgeDir = 0;
      setEdge(0);
    };
    // Am Rand festhalten: nach kurzer Zeit eine Seite weiter bzw. zurück, dann immer wieder
    const flip = (dir: -1 | 1) => {
      const el = scroller.current;
      if (!el) return;
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * el.clientWidth, behavior: reduceMotion ? "auto" : "smooth" });
      edgeTimer.current = window.setTimeout(() => flip(dir), 1100);
    };
    const onMove = (e: PointerEvent) => {
      const p = press.current;
      const d = dragRef.current;
      if (!d) {
        if (!p) return;
        const moved = Math.hypot(e.clientX - p.x, e.clientY - p.y);
        if (p.mouse && moved > 6) {
          setDragState({ id: p.id, x: e.clientX, y: e.clientY, target: findTarget(e.clientX, e.clientY) });
        } else if (!p.mouse && moved > 10) {
          // Finger bewegt sich vor dem Festhalten: das ist Wischen bzw. Scrollen
          if (p.timer) window.clearTimeout(p.timer);
          press.current = null;
        }
        return;
      }
      setDragState({ ...d, x: e.clientX, y: e.clientY, target: findTarget(e.clientX, e.clientY) });
      const el = scroller.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const zone = Math.max(36, r.width * 0.1);
      const dir = e.clientX < r.left + zone ? -1 : e.clientX > r.right - zone ? 1 : 0;
      if (dir === edgeDir) return;
      stopEdge();
      if (dir !== 0) {
        edgeDir = dir;
        setEdge(dir);
        edgeTimer.current = window.setTimeout(() => flip(dir), 550);
      }
    };
    const onUp = () => {
      const p = press.current;
      if (p?.timer) window.clearTimeout(p.timer);
      press.current = null;
      stopEdge();
      const d = dragRef.current;
      if (!d) return;
      suppressClick.current = true;
      window.setTimeout(() => (suppressClick.current = false), 50);
      setDragState(null);
      if (d.target !== null) dropRef.current(d.id, d.target);
    };
    // Während des Ziehens darf die Seite nicht scrollen
    const onTouchMove = (e: TouchEvent) => {
      if (dragRef.current) e.preventDefault();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      document.removeEventListener("touchmove", onTouchMove);
      if (edgeTimer.current) window.clearTimeout(edgeTimer.current);
    };
  }, [sortable, findTarget, setDragState]);

  // Ziel-Fach neu bestimmen, wenn umgeblättert wurde (Finger steht still, Seite bewegt sich)
  useEffect(() => {
    const d = dragRef.current;
    if (!d) return;
    const tgt = findTarget(d.x, d.y);
    if (tgt !== d.target) setDragState({ ...d, target: tgt });
  }, [page, findTarget, setDragState]);

  const dragged = drag ? cards.find((x) => x.id === drag.id) : null;

  const labelForPage = (index: number) => perView > 1
    ? t("pages", { from: index + 1, to: Math.min(index + perView, pageCount), count: pageCount })
    : t("page", { page: index + 1, count: pageCount });
  const markedOptions = COLLECTION_MARKS.map((mark) => ({
    mark, count: cards.filter((card) => matchesMark(card.mark, mark)).length,
  })).filter(({ mark, count }) => mark === "alle" || (count > 0 && count < cards.length) || mark === highlight);
  const pagerButton = "grid size-11 shrink-0 place-items-center rounded-xl border border-line bg-night-2 text-cream hover:border-brand focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40";
  const pagerOptions = Math.max(1, pageCount - perView + 1);

  return (
    // Im Binder ziehen und blättern die Finger Karten – dort keine Zurück- oder Neuladen-Geste
    <div className="space-y-3" data-no-nav-gesture>
      {canAdd && (
        <div className="flex flex-wrap items-start justify-between gap-2">
          <button type="button" onClick={() => setSheet({ pocket: null })} className="btn-primary min-h-11">
            + {t("addCards")}
          </button>
          {cards.length > 0 && (
            <details className="rounded-xl border border-line bg-night-2 text-sm text-cream/75">
              <summary className="min-h-11 cursor-pointer px-3 py-3 font-semibold">{t("organizeHelp")}</summary>
              <p className="max-w-sm px-3 pb-3">{t("sortIntro")}</p>
            </details>
          )}
        </div>
      )}
      {drag && <p className="text-sm text-cream/80" role="status">{t("dragging")}</p>}
      <FormError code={error} />
      {cards.length === 0 && (
        <p className="rounded-xl border border-dashed border-line bg-night-2 px-4 py-3 text-sm text-cream/75">
          {t(canAdd ? "emptyOwnerGuide" : "emptyViewer")}
        </p>
      )}

      {markedOptions.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("highlight")}>
          {markedOptions.map(({ mark, count }) => (
            <button
              key={mark}
              type="button"
              onClick={() => setHighlight(mark)}
              aria-pressed={highlight === mark}
              className={`min-h-11 rounded-full border px-3 py-1.5 text-sm ${
                highlight === mark ? "border-brand bg-brand/15 font-semibold text-brand-ink" : "border-line text-cream/75 hover:bg-tint/5"
              }`}
            >
              {tC(`mark_${mark}`)} ({count})
            </button>
          ))}
        </div>
      )}

      {pagerOptions > 1 && (
        <nav className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-2" aria-label={t("pagesLabel")}>
          <button type="button" onClick={() => go(-1)} disabled={page === 0} className={pagerButton} aria-label={t("pagePrev")}>
            <span aria-hidden className="text-2xl">‹</span>
          </button>
          <select
            className="input min-h-11 min-w-0 text-center font-bold"
            aria-label={t("jumpToPage")}
            value={clampBinderPage(page, pageCount, perView)}
            onChange={(event) => goToPage(Number(event.target.value))}
          >
            {Array.from({ length: pagerOptions }, (_, index) => (
              <option key={index} value={index}>{labelForPage(index)}</option>
            ))}
          </select>
          <button type="button" onClick={() => go(1)} disabled={page + perView >= pageCount} className={pagerButton} aria-label={t("pageNext")}>
            <span aria-hidden className="text-2xl">›</span>
          </button>
        </nav>
      )}

      {/* Einband */}
      <div
        className="relative rounded-xl p-2 shadow-[0_20px_40px_-20px_rgba(0,0,0,0.9)] sm:p-3"
        style={{ background: `radial-gradient(140% 100% at 20% 0%, ${c.base} 0%, ${c.edge} 100%)` }}
      >
        {effect !== "none" && <span aria-hidden className={`binder-fx binder-fx-${effect}`} />}
        {/* Leuchtender Pfeil am Rand: gleich wird umgeblättert */}
        {drag && edge !== 0 && (
          <span
            aria-hidden
            className={`pointer-events-none absolute inset-y-0 z-10 flex w-12 items-center justify-center text-3xl font-bold text-brand ${
              edge < 0 ? "left-0 rounded-l-xl bg-gradient-to-r" : "right-0 rounded-r-xl bg-gradient-to-l"
            } from-brand/45 to-transparent animate-pulse`}
          >
            {edge < 0 ? "‹" : "›"}
          </span>
        )}
        <div
          ref={scroller}
          className="relative flex snap-x snap-mandatory overflow-x-auto rounded-lg [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          aria-label={t("pagesLabel")}
        >
          {Array.from({ length: pageCount }, (_, p) => (
            <section
              key={p}
              aria-label={t("page", { page: p + 1, count: pageCount })}
              className={`theme-dark relative w-full shrink-0 snap-start bg-[#0f1419] py-3 pr-3 pl-7 md:w-1/2 ${
                p % 2 === 0 ? "md:rounded-l-lg md:border-r md:border-black/60" : "md:rounded-r-lg"
              } rounded-lg md:rounded-none`}
            >
              {/* Lochung für die Ringe */}
              <span aria-hidden className="absolute inset-y-0 left-2 flex flex-col justify-around py-[12%]">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="size-2.5 rounded-full bg-black shadow-[inset_0_1px_2px_rgba(255,255,255,0.25)]" />
                ))}
              </span>
              <ol className="grid grid-cols-3 gap-1.5 sm:gap-2">
                {Array.from({ length: POCKETS_PER_PAGE }, (_, i) => {
                  const pocket = p * POCKETS_PER_PAGE + i;
                  const card = byPocket.get(pocket);
                  const inner = (
                    <>
                      {card?.front ? (
                        <img src={card.front} alt={card.title} draggable={false} loading={p < 2 ? "eager" : "lazy"} className="absolute inset-[3px] h-[calc(100%-6px)] w-[calc(100%-6px)] rounded-[4px] object-cover" />
                      ) : card ? (
                        <span className="absolute inset-[3px] flex items-center justify-center rounded-[4px] bg-night-3 p-1 text-center text-[10px] text-cream/70">{card.title}</span>
                      ) : null}
                      {/* Schutzhülle: Glanz und Einstecklasche */}
                      <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[6px] bg-[linear-gradient(125deg,rgba(255,255,255,0.22)_0%,rgba(255,255,255,0.04)_30%,transparent_55%,rgba(255,255,255,0.08)_100%)]" />
                      <span aria-hidden className="pointer-events-none absolute inset-x-1 top-[6%] h-px bg-white/25" />
                      {card?.mark && (
                        <span className="absolute right-1 top-1 rounded bg-brand px-1 py-0.5 text-[10px] font-bold leading-none text-on-brand shadow" title={tOffer(card.mark)}>
                          <OfferIcon offer={card.mark} className="size-3" />
                        </span>
                      )}
                      {card && card.quantity > 1 && (
                        <span className="absolute bottom-1 left-1 rounded bg-night/85 px-1 py-0.5 text-[10px] font-semibold leading-none text-cream">×{card.quantity}</span>
                      )}
                    </>
                  );
                  const isTarget = drag !== null && drag.target === pocket;
                  const isOrigin = drag !== null && card?.id === drag.id;
                  const pocketClass = `relative block aspect-[63/88] rounded-[6px] border transition-shadow select-none [-webkit-touch-callout:none] ${
                    isTarget
                      ? "border-brand ring-2 ring-brand shadow-[0_0_18px_4px_rgba(92,229,233,0.75)]"
                      : card
                          ? "border-white/20"
                          : "border-dashed border-white/12 bg-white/[0.025]"
                  } ${isOrigin ? "opacity-30" : ""} ${card && !matchesMark(card.mark, highlight) ? "opacity-25 grayscale" : ""}`;
                  const refFn = (el: HTMLElement | null) => {
                    if (el) pocketEls.current.set(pocket, el);
                    else pocketEls.current.delete(pocket);
                  };
                  const pressProps = card && sortable
                    ? {
                        onPointerDown: (ev: React.PointerEvent) => startPress(ev, card),
                        onContextMenu: (ev: React.MouseEvent) => ev.preventDefault(),
                        onClickCapture: (ev: React.MouseEvent) => {
                          if (suppressClick.current) {
                            ev.preventDefault();
                            ev.stopPropagation();
                          }
                        },
                        draggable: false,
                      }
                    : {};
                  return (
                    <li key={pocket} className="relative">
                      {card && sortable ? (
                        // Eigener Binder: Antippen öffnet das Schnell-Markieren, Gedrückthalten verschiebt
                        <button
                          type="button"
                          ref={refFn}
                          {...pressProps}
                          onClick={() => {
                            writeSavedBinderPage(pageStorageKey, pageForPocket(card.pocket, POCKETS_PER_PAGE, perView));
                            setQuickId(card.id);
                          }}
                          className={`${pocketClass} w-full hover:-translate-y-0.5`}
                          title={card.title}
                          aria-label={t("pocketCard", { title: card.title })}
                        >
                          {inner}
                        </button>
                      ) : card ? (
                        <Link
                          href={`/marktplatz/${card.id}`}
                          ref={refFn}
                          onClick={() => writeSavedBinderPage(pageStorageKey, pageForPocket(card.pocket, POCKETS_PER_PAGE, perView))}
                          className={`${pocketClass} hover:-translate-y-0.5`}
                          title={card.title}
                        >
                          {inner}
                        </Link>
                      ) : canAdd ? (
                        // Leeres Fach im eigenen Binder: Plus zum Einsortieren genau hier
                        <button
                          type="button"
                          ref={refFn}
                          onClick={() => setSheet({ pocket })}
                          className={`${pocketClass} group w-full hover:border-brand/70 hover:bg-brand/5`}
                          aria-label={t("pocketAdd", { pocket: pocket + 1 })}
                        >
                          <span className="absolute inset-0 flex items-center justify-center text-2xl font-light text-cream/25 group-hover:text-brand-ink">+</span>
                        </button>
                      ) : (
                        <span ref={refFn} className={pocketClass} aria-label={t("pocketEmpty", { pocket: pocket + 1 })} />
                      )}
                      {/* Herz: andere können der Karte ein Herz geben, eigene zeigen die Anzahl */}
                      {card && ownerId && !drag && (
                        <CardLikeButton
                          key={card.id}
                          listingId={card.id}
                          ownerId={ownerId}
                          count={likes[card.id]?.count ?? 0}
                          liked={likes[card.id]?.liked ?? false}
                          mine={own}
                          loggedIn={loggedIn}
                          small
                        />
                      )}
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      </div>

      {drag &&
        dragged &&
        createPortal(
          <div className="binder-drag-ghost w-24" style={{ left: drag.x, top: drag.y }} aria-hidden>
            {dragged.front ? (
              <img src={dragged.front} alt="" className="aspect-[63/88] w-full object-cover" />
            ) : (
              <span className="flex aspect-[63/88] items-center justify-center bg-night-3 p-1 text-center text-[10px]">{dragged.title}</span>
            )}
          </div>,
          document.body,
        )}

      {quick && (
        <QuickMarkSheet
          card={quick}
          returnTo={returnTo ?? ""}
          onClose={() => setQuickId(null)}
          onMarked={(mark, offer, cents) => {
            const nextMark = mark as PocketCard["mark"];
            setCards((list) =>
              list.map((x) => (x.id === quick.id ? { ...x, mark: nextMark, offer, price_cents: cents } : x)),
            );
          }}
          onDeleted={() => {
            setCards((list) => list.filter((x) => x.id !== quick.id));
            setQuickId(null);
          }}
        />
      )}

      {sheet && binderId && (
        <AddToBinderSheet binderId={binderId} pocket={sheet.pocket} cards={pickable} onClose={() => setSheet(null)} canScan={canScan} />
      )}

    </div>
  );
}
