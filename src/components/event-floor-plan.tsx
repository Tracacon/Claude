"use client";
/* eslint-disable @next/next/no-img-element -- Lokale und bereits veröffentlichte Odoo-Logos, nur bei vorhandenem Bild. */

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ShareButton } from "./share-button";
import { EventWalkthroughLink } from "./event-walkthrough-link";
import { Link } from "@/i18n/navigation";
import { dealerLogoUrl } from "@/lib/dealer-challenge";
import type { StandInfo } from "@/lib/stand-infos";
import type { FloorBrands } from "@/lib/event-details";
import type { FloorLogos } from "@/lib/event-floor-dealers";
import type { FloorCharacters } from "@/lib/dealer-challenge";
import {
  FLOOR_AREAS,
  FLOOR_BADGES,
  FLOOR_DEALERS,
  FLOOR_FOOD_CHILL,
  FLOOR_MARKERS,
  FLOOR_PATH,
  FLOOR_TABLES,
  FLOOR_VIEWBOX,
  standLabel,
  standPath,
} from "@/lib/event-floor-plan";

const FLOOR_WIDTH = Number(FLOOR_VIEWBOX.split(" ")[2]);
const TABLE_FILL = { purple: "#653aa5", red: "#d84b60", lime: "#b9ed74", turquoise: "#52cbd4" } as const;

/** Erste Position jeder Standnummer (manche Stände haben zwei Schilder): dort steht der Charakter der Händler-Challenge */
const FIRST_BADGE = FLOOR_BADGES.filter(([nr], i) => FLOOR_BADGES.findIndex(([n]) => n === nr) === i);

/** Wie viele Tische hat jeder Stand? */
const TABLE_COUNT = FLOOR_TABLES.reduce((m, t) => (t.nr ? m.set(t.nr, (m.get(t.nr) ?? 0) + 1) : m), new Map<number, number>());

/**
 * Ausstellerplan mit allen Händlertischen. Jeder Stand trägt auf seinen eigenen Tischen ein rundes Schild mit
 * Logo und Standnummer (die Laufwege bleiben frei). Darunter die Händlerleiste zum Durchwischen: Händler antippen,
 * seine Tische leuchten auf und der Kasten zeigt, was er mitbringt. Stand im Plan antippen wählt denselben Händler.
 */
export function EventFloorPlan({ logos, brands = {}, infos = {}, characters = {}, id = "hallenplan", initialStand = null, eventId, showTour = false }: {
  logos: FloorLogos;
  brands?: FloorBrands;
  /** Eigene Angaben der Händler je Standnummer (Händlerleiste) */
  infos?: Record<number, StandInfo>;
  /** Stand, der beim Öffnen schon aufleuchtet (z. B. „Mein Stand im Hallenplan“ aus dem Händlerprofil) */
  initialStand?: number | null;
  /** Händler-Challenge: runde Charakterbilder über den Ständen, gesammelte mit Haken */
  characters?: FloorCharacters;
  id?: string;
  eventId?: string;
  showTour?: boolean;
}) {
  const t = useTranslations("FloorPlan");
  const events = useTranslations("Events");
  const tD = useTranslations("DealerProfile");
  const [active, setActive] = useState<number | null>(() => (initialStand && FLOOR_DEALERS.some((d) => d.nr === initialStand) ? initialStand : null));
  const toggle = (nr: number) => setActive((cur) => (cur === nr ? null : nr));
  const nameFor = (nr: number, fallback: string) => brands[nr]?.name ?? fallback;
  const activeDealer = FLOOR_DEALERS.find((d) => d.nr === active);
  const [unavailable, setUnavailable] = useState<ReadonlySet<string>>(() => new Set());
  const sourcesFor = (nr: number) => (logos[nr] ?? [])
    .map(group => group.find(src => !unavailable.has(src))).filter((src): src is string => Boolean(src));
  const hideBroken = (src: string) => setUnavailable(prev => prev.has(src) ? prev : new Set(prev).add(src));
  const bgFor = (nr: number) => nr === 9 || nr === 31 ? "#19121f" : "#fbf8f3";
  /** Bilder eines Stands, das selbst hochgeladene Logo zuerst */
  const logosFor = (nr: number) => {
    const own = infos[nr]?.logo ? dealerLogoUrl(infos[nr].logo!) : null;
    const all = [brands[nr]?.logo, own, ...sourcesFor(nr)];
    return [...new Set(all.filter((src): src is string => !!src && !unavailable.has(src)))];
  };
  const activeInfo = active === null ? null : infos[active] ?? null;
  const scroller = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const next = () => setActive((cur) => {
    const i = FLOOR_DEALERS.findIndex((d) => d.nr === cur);
    return FLOOR_DEALERS[(i + 1) % FLOOR_DEALERS.length].nr;
  });

  // Händlerleiste: den gewählten Händler in die Mitte schieben (nur die Leiste, nicht die Seite)
  useEffect(() => {
    const el = strip.current;
    const chip = active === null ? null : el?.querySelector<HTMLElement>(`[data-stand-chip="${active}"]`);
    if (!el || !chip) return;
    el.scrollTo({ left: chip.offsetLeft - (el.clientWidth - chip.offsetWidth) / 2, behavior: "smooth" });
  }, [active]);

  // Am Handy ist der Plan breiter als der Bildschirm: zu den Tischen des gewählten Händlers schieben
  useEffect(() => {
    const el = scroller.current;
    if (!el || active === null || el.scrollWidth <= el.clientWidth) return;
    const xs = FLOOR_TABLES.filter((tb) => tb.nr === active).map((tb) => tb.x + tb.w / 2);
    if (!xs.length) return;
    const center = (Math.min(...xs) + Math.max(...xs)) / 2 / FLOOR_WIDTH;
    el.scrollTo({ left: center * el.scrollWidth - el.clientWidth / 2, behavior: "smooth" });
    el.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active]);

  return (
    <section id={id} aria-labelledby={`${id}-titel`} className="card scroll-mt-24 space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 id={`${id}-titel`} className="text-3xl">{t("title")}</h2>
          <p className="text-sm text-cream/80">{t("hint")}</p>
          <p className="text-xs text-cream/70 sm:hidden">{t("swipe")}</p>
        </div>
        {showTour && eventId && <EventWalkthroughLink label={t("tour")} eventId={eventId} />}
      </div>

      <select aria-label={t("title")} className="input w-full min-w-0 max-w-full" value={active ?? ""}
        onChange={(e) => setActive(e.target.value ? Number(e.target.value) : null)}>
        <option value="">{t("title")}</option>
        {FLOOR_DEALERS.map((d) => (
          <option value={d.nr} key={d.nr}>{standLabel(d.nr)} · {nameFor(d.nr, d.name)}</option>
        ))}
      </select>
      <div ref={scroller} className="overflow-x-auto rounded-xl border-2 border-ink bg-[#fbf8f3] p-1 sm:p-2">
        <svg viewBox={FLOOR_VIEWBOX} className="block h-auto w-full min-w-[640px]" role="img" aria-label={t("alt")} aria-describedby={`${id}-durchgang`}>
          <path d={FLOOR_PATH} fill="#e1f4ef" stroke="#7cc8b4" strokeWidth="1.5" />
          {FLOOR_AREAS.map((a) => (
            <g key={a.key}>
              {a.rect ? (
                <rect x={a.rect[0]} y={a.rect[1]} width={a.rect[2]} height={a.rect[3]} rx="6" fill={a.fill} stroke="#120d17" strokeWidth="1.5" />
              ) : (
                <path d={a.d} fill={a.fill} stroke="#120d17" strokeWidth="1.5" />
              )}
              <text x={a.label.x} y={a.label.y} textAnchor="middle" dominantBaseline="central" fill="#120d17" fontSize="17" fontWeight="800" fontFamily="var(--font-display)">
                {t(`area_${a.key}`).toUpperCase()}
              </text>
            </g>
          ))}
          <g data-route="food-chill" aria-hidden="true">
            <rect x={FLOOR_FOOD_CHILL.bridge[0]} y={FLOOR_FOOD_CHILL.bridge[1]}
              width={FLOOR_FOOD_CHILL.bridge[2]} height={FLOOR_FOOD_CHILL.bridge[3]} rx="1" fill="#d4f4e9" />
            <path d={FLOOR_FOOD_CHILL.arrows} fill="none" stroke="#146456" strokeWidth="3.5"
              strokeLinecap="round" strokeLinejoin="round" />
          </g>
          {FLOOR_MARKERS.map((m) => {
            const label = t(`marker_${m.key}`).toUpperCase();
            const w = label.length * 9 + 18;
            return (
              <g key={m.key} transform={`translate(${m.x} ${m.y})`}>
                <rect x={-w / 2} y="-13" width={w} height="26" rx="6" fill={m.fill} />
                <text textAnchor="middle" dominantBaseline="central" fill="#fff" fontSize="15" fontWeight="800" fontFamily="var(--font-display)">{label}</text>
              </g>
            );
          })}
          {FLOOR_TABLES.map((tb, i) => {
            const on = active !== null && tb.nr === active;
            const dim = active !== null && !on;
            const dealer = tb.nr ? FLOOR_DEALERS.find((d) => d.nr === tb.nr) : undefined;
            return (
              <rect
                key={i}
                x={tb.x}
                y={tb.y}
                width={tb.w}
                height={tb.h}
                transform={tb.angle ? `rotate(${tb.angle} ${tb.x + tb.w / 2} ${tb.y + tb.h / 2})` : undefined}
                rx="1.5"
                fill={on ? "#ffd23f" : tb.nr ? TABLE_FILL[tb.color] : "#fff"}
                stroke={on ? "#120d17" : tb.nr ? "#fff" : "#8a8f98"}
                strokeWidth={on ? 2 : tb.nr ? 0.8 : 1.2}
                strokeDasharray={tb.nr ? undefined : "3 2"}
                opacity={dim ? 0.35 : 1}
                className={tb.nr ? "cursor-pointer" : undefined}
                onClick={tb.nr ? () => toggle(tb.nr!) : undefined}
              >
                <title>{dealer ? `${standLabel(dealer.nr)} · ${nameFor(dealer.nr, dealer.name)}` : t("freeTable")}</title>
              </rect>
            );
          })}
          {FLOOR_BADGES.map(([nr, x, y], i) => {
            const on = nr === active;
            const logo = logosFor(nr)[0];
            const clip = `${id}-schild-${i}`;
            return (
              <g key={`${nr}-${x}`} transform={`translate(${x} ${y})`} className="cursor-pointer" onClick={() => toggle(nr)}
                data-stand-schild={nr} opacity={active !== null && !on ? 0.6 : 1}>
                <circle r={on ? 14 : 11} fill={logo ? bgFor(nr) : on ? "#ffd23f" : "#fff"} stroke={on ? "#ffd23f" : "#120d17"} strokeWidth={on ? 3.5 : 1.3} />
                {logo ? (
                  <>
                    <clipPath id={clip}><circle r={on ? 12.5 : 10} /></clipPath>
                    <image href={logo} x={on ? -12.5 : -10} y={on ? -12.5 : -10} width={on ? 25 : 20} height={on ? 25 : 20}
                      clipPath={`url(#${clip})`} preserveAspectRatio="xMidYMid meet" onError={() => hideBroken(logo)} />
                    <g transform={`translate(${on ? 11 : 9} ${on ? -11 : -9})`}>
                      <circle r="6.5" fill="#120d17" stroke="#fff" strokeWidth="0.8" />
                      <text textAnchor="middle" dominantBaseline="central" fill="#fff" fontSize="7.5" fontWeight="900" fontFamily="system-ui, sans-serif">{standLabel(nr)}</text>
                    </g>
                  </>
                ) : (
                  <text textAnchor="middle" dominantBaseline="central" fill="#120d17" fontSize="10.5" fontWeight="900" fontFamily="system-ui, sans-serif">{standLabel(nr)}</text>
                )}
                <title>{`${standLabel(nr)} · ${nameFor(nr, FLOOR_DEALERS.find((d) => d.nr === nr)?.name ?? "")}`}</title>
              </g>
            );
          })}
          {FIRST_BADGE.filter(([nr]) => characters[nr]).map(([nr, x, y]) => {
            const c = characters[nr];
            const clip = `${id}-figur-${nr}`;
            return (
              <g key={`figur-${nr}`} transform={`translate(${x} ${y - 26})`} className="cursor-pointer" onClick={() => toggle(nr)}
                data-stand-figur={nr}>
                <clipPath id={clip}><circle r="14" /></clipPath>
                <circle r="16" fill="#fff" stroke={c.done ? "#298a79" : "#120d17"} strokeWidth={c.done ? 3 : 1.5} />
                <image href={c.src} x="-14" y="-14" width="28" height="28" clipPath={`url(#${clip})`} preserveAspectRatio="xMidYMid slice" />
                {c.done && (
                  <g transform="translate(12 -12)">
                    <circle r="6" fill="#298a79" stroke="#fff" strokeWidth="1" />
                    <path d="M-3 0 -1 2.5 3 -2.5" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p id={`${id}-durchgang`} className="text-sm text-cream/80">
          <span aria-hidden="true" className="mr-2 font-black text-brand">↔</span>{t("foodChill")}
        </p>
        <button type="button" className="link min-h-11 text-sm sm:hidden" onClick={() => {
          const el = scroller.current;
          if (!el) return;
          const center = (FLOOR_FOOD_CHILL.bridge[0] + FLOOR_FOOD_CHILL.bridge[2] / 2) / FLOOR_WIDTH;
          el.scrollTo({ left: center * el.scrollWidth - el.clientWidth / 2 });
          el.scrollIntoView({ block: "nearest" });
        }}>
          {t("showConnection")}
        </button>
      </div>
      <div ref={strip} role="list" aria-label={t("stripLabel")}
        className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6">
        {FLOOR_DEALERS.map((d) => {
          const on = d.nr === active;
          const logo = logosFor(d.nr)[0];
          return (
            <div key={d.nr} role="listitem" className="shrink-0 snap-center">
              <button
                type="button"
                data-stand-chip={d.nr}
                aria-pressed={on}
                onClick={() => toggle(d.nr)}
                className={`flex min-h-11 items-center gap-2 rounded-full border-2 py-1 pl-1 pr-3 text-left text-sm font-bold transition ${on ? "border-ink bg-sun text-[#120d17]" : "border-line bg-night-2 hover:border-brand/60"}`}
              >
                {logo ? (
                  <span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-full border border-ink" style={{ backgroundColor: bgFor(d.nr) }}>
                    <img src={logo} className="size-full object-contain" loading="lazy" onError={() => hideBroken(logo)} alt="" />
                  </span>
                ) : characters[d.nr] ? (
                  <img src={characters[d.nr].src} alt="" loading="lazy" className="size-8 shrink-0 rounded-full border border-ink object-cover" />
                ) : null}
                <span className="grid h-6 min-w-7 place-items-center rounded-md bg-brand px-1 text-xs font-black text-on-brand">{standLabel(d.nr)}</span>
                <span className="whitespace-nowrap">{nameFor(d.nr, d.name)}</span>
              </button>
            </div>
          );
        })}
      </div>

      <div aria-live="polite">
        {activeDealer ? (
          <div className="space-y-3 rounded-2xl border-[3px] border-ink bg-night-2 p-4 shadow-pop" data-stand-karte={activeDealer.nr}>
            <div className="flex items-center gap-3">
              {logosFor(activeDealer.nr).slice(0, 2).map((src) => (
                <span key={src} className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-ink" style={{ backgroundColor: bgFor(activeDealer.nr) }}>
                  <img src={src} className="size-full object-contain" onError={() => hideBroken(src)} alt="" />
                </span>
              ))}
              <div className="min-w-0">
                <h3 className="break-words text-xl font-bold normal-case">{nameFor(activeDealer.nr, activeDealer.name)}</h3>
                <p className="text-sm text-cream/75">
                  {t("standLine", { nr: standLabel(activeDealer.nr), count: TABLE_COUNT.get(activeDealer.nr) ?? 0 })}
                  {activeInfo?.shopName && activeInfo.shopName.toLowerCase() !== nameFor(activeDealer.nr, activeDealer.name).toLowerCase() ? ` · ${activeInfo.shopName}` : ""}
                </p>
              </div>
            </div>
            {activeInfo && (activeInfo.tcgs.length > 0 || activeInfo.products.length > 0) && (
              <div className="flex flex-wrap gap-1.5">
                {activeInfo.tcgs.map((x) => <span key={x} className="rounded-lg bg-brand px-2 py-0.5 text-xs font-bold text-on-brand">{x}</span>)}
                {activeInfo.products.map((x) => <span key={x} className="rounded-lg bg-sun px-2 py-0.5 text-xs font-bold text-[#120d17]">{tD(`product_${x}` as "product_singles")}</span>)}
              </div>
            )}
            {activeInfo?.about && <p className="whitespace-pre-line break-words text-sm text-cream/90">{activeInfo.about}</p>}
            {activeInfo && (activeInfo.note || activeInfo.city || activeInfo.address || activeInfo.link) ? (
              <dl className="grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-1.5 text-sm">
                {activeInfo.note && (<><dt className="text-cream/60">{t("infoBrings")}</dt><dd className="whitespace-pre-line break-words">{activeInfo.note}</dd></>)}
                {activeInfo.city && (<><dt className="text-cream/60">{t("infoFrom")}</dt><dd className="break-words">{activeInfo.city}</dd></>)}
                {activeInfo.address && (<><dt className="text-cream/60">{t("infoShop")}</dt><dd className="break-words">{activeInfo.address}</dd></>)}
                {activeInfo.link && (<><dt className="text-cream/60">{t("infoLink")}</dt><dd className="break-all"><a href={activeInfo.link.href} target="_blank" rel="noopener noreferrer nofollow" className="link">{activeInfo.link.label}</a></dd></>)}
              </dl>
            ) : !activeInfo ? (
              <p className="text-sm text-cream/70">{t("infoEmpty")}</p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {eventId && <ShareButton key={activeDealer.nr} title={`${standLabel(activeDealer.nr)} · ${nameFor(activeDealer.nr, activeDealer.name)}`}
                path={standPath(eventId, activeDealer.nr)} label={events("share")} copied={events("copied")} />}
              {activeInfo?.shop && (
                <Link
                  href={activeInfo.shop.listings > 0
                    ? { pathname: `/u/${activeInfo.shop.nickname}`, query: { tab: "inserate" } }
                    : `/u/${activeInfo.shop.nickname}`}
                  className="btn-primary flex-1 whitespace-nowrap"
                >
                  {activeInfo.shop.listings > 0 ? t("toShop", { count: activeInfo.shop.listings }) : t("toDealerProfile")}
                </Link>
              )}
              {showTour && eventId && (
                <EventWalkthroughLink
                  label={t("viewStandIn3d")}
                  eventId={eventId}
                  stand={standLabel(activeDealer.nr)}
                  className={`${activeInfo?.shop ? "btn-ghost" : "btn-primary"} inline-flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap`}
                />
              )}
              <button type="button" className="btn-ghost flex-1 whitespace-nowrap" onClick={next}>{t("nextStand")} ›</button>
            </div>
          </div>
        ) : (
          <p className="min-h-6 text-sm font-bold">{t("tapHint")}</p>
        )}
      </div>
    </section>
  );
}
