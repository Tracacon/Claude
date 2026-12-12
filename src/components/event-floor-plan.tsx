"use client";
/* eslint-disable @next/next/no-img-element -- Lokale und bereits veröffentlichte Odoo-Logos, nur bei vorhandenem Bild. */

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { EventWalkthroughLink } from "./event-walkthrough-link";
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
} from "@/lib/event-floor-plan";

const FLOOR_WIDTH = Number(FLOOR_VIEWBOX.split(" ")[2]);
const TABLE_FILL = { purple: "#653aa5", red: "#d84b60", lime: "#b9ed74" } as const;

/** Erste Position jeder Standnummer (manche Stände haben zwei Schilder): dort steht der Charakter der Händler-Challenge */
const FIRST_BADGE = FLOOR_BADGES.filter(([nr], i) => FLOOR_BADGES.findIndex(([n]) => n === nr) === i);

/** Wie viele Tische hat jeder Stand? */
const TABLE_COUNT = FLOOR_TABLES.reduce((m, t) => (t.nr ? m.set(t.nr, (m.get(t.nr) ?? 0) + 1) : m), new Map<number, number>());

/**
 * Ausstellerplan mit allen Händlertischen. Händler in der Liste antippen: seine Tische leuchten im Plan auf.
 * Stand im Plan antippen: der Händler wird in der Liste markiert.
 */
export function EventFloorPlan({ logos, characters = {}, id = "hallenplan", initialStand = null, eventId }: {
  logos: FloorLogos;
  /** Stand, der beim Öffnen schon aufleuchtet (z. B. „Mein Stand im Hallenplan“ aus dem Händlerprofil) */
  initialStand?: number | null;
  /** Händler-Challenge: runde Charakterbilder über den Ständen, gesammelte mit Haken */
  characters?: FloorCharacters;
  id?: string;
  eventId?: string;
}) {
  const t = useTranslations("FloorPlan");
  const [active, setActive] = useState<number | null>(() => (initialStand && FLOOR_DEALERS.some((d) => d.nr === initialStand) ? initialStand : null));
  const toggle = (nr: number) => setActive((cur) => (cur === nr ? null : nr));
  const activeDealer = FLOOR_DEALERS.find((d) => d.nr === active);
  const [unavailable, setUnavailable] = useState<ReadonlySet<string>>(() => new Set());
  const sourcesFor = (nr: number) => (logos[nr] ?? [])
    .map(group => group.find(src => !unavailable.has(src))).filter((src): src is string => Boolean(src));
  const hideBroken = (src: string) => setUnavailable(prev => prev.has(src) ? prev : new Set(prev).add(src));
  const bgFor = (nr: number) => nr === 9 || nr === 31 ? "#19121f" : "#fbf8f3";
  const activeLogos = active === null ? [] : sourcesFor(active);
  const scroller = useRef<HTMLDivElement>(null);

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
        <EventWalkthroughLink label={t("tour")} eventId={eventId} />
      </div>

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
                rx="1.5"
                fill={on ? "#ffd23f" : tb.nr ? TABLE_FILL[tb.color] : "#fff"}
                stroke={on ? "#120d17" : tb.nr ? "#fff" : "#8a8f98"}
                strokeWidth={on ? 2 : tb.nr ? 0.8 : 1.2}
                strokeDasharray={tb.nr ? undefined : "3 2"}
                opacity={dim ? 0.35 : 1}
                className={tb.nr ? "cursor-pointer" : undefined}
                onClick={tb.nr ? () => toggle(tb.nr!) : undefined}
              >
                <title>{dealer ? `${dealer.nr} · ${dealer.name}` : t("freeTable")}</title>
              </rect>
            );
          })}
          {FLOOR_BADGES.map(([nr, x, y]) => {
            const on = nr === active;
            return (
              <g key={`${nr}-${x}`} transform={`translate(${x} ${y})`} className="cursor-pointer" onClick={() => toggle(nr)}>
                <rect x="-11" y="-8" width="22" height="16" rx="5" fill={on ? "#ffd23f" : "#fff"} stroke="#120d17" strokeWidth={on ? 2 : 1.2} />
                <text textAnchor="middle" dominantBaseline="central" fill="#120d17" fontSize="10.5" fontWeight="900" fontFamily="system-ui, sans-serif">{nr}</text>
                {sourcesFor(nr).length > 0 && !on && <circle cx="10" cy="-7" r="3" fill="#298a79" stroke="#fff" strokeWidth="1" />}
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
          {activeLogos.length > 0 && FLOOR_BADGES.filter(([nr]) => nr === active).map(([nr, x, y]) => {
            const width = activeLogos.length * 52 + 2;
            return (
              <g key={`${nr}-logo-${x}`}
                transform={`translate(${Math.min(FLOOR_WIDTH - width - 4, Math.max(4, x - width / 2))} ${y - 66})`}
                data-stand-logo={nr} pointerEvents="none" aria-hidden="true">
                <rect width={width} height="52" rx="8" fill={bgFor(nr)} stroke="#120d17" strokeWidth="1.5" />
                {activeLogos.map((src, i) => (
                  <image key={src} href={src} x={i * 52 + 4} y="4" width="46" height="44" onError={() => hideBroken(src)} />
                ))}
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
      <p aria-live="polite" className="min-h-6 text-sm font-bold">
        {activeDealer ? t("selected", { nr: activeDealer.nr, name: activeDealer.name, count: TABLE_COUNT.get(activeDealer.nr) ?? 0 }) : t("tapHint")}
      </p>

      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {FLOOR_DEALERS.map((d) => {
          const on = d.nr === active;
          const logos = sourcesFor(d.nr);
          return (
            <li key={d.nr}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => toggle(d.nr)}
                className={`flex min-h-12 w-full items-center gap-2 rounded-lg border-2 px-2 py-1.5 text-left text-sm font-bold transition ${on ? "border-ink bg-sun text-[#120d17]" : "border-line bg-night-2 hover:border-brand/60"}`}
              >
                <span className="grid h-6 min-w-8 place-items-center rounded-md bg-brand px-1 text-xs font-black text-on-brand">{d.nr}</span>
                {logos.map(src => (
                  <span key={src} className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-md"
                    style={{ backgroundColor: bgFor(d.nr) }}>
                    <img src={src} className="size-full object-contain p-0.5" loading="lazy"
                      onError={() => hideBroken(src)} alt="" />
                  </span>
                ))}
                {characters[d.nr] && (
                  <img src={characters[d.nr].src} alt="" loading="lazy"
                    className={`size-8 shrink-0 rounded-full border-2 object-cover ${characters[d.nr].done ? "border-brand" : "border-line"}`} />
                )}
                <span className="min-w-0 flex-1 break-words">{d.name}</span>
                <span className="shrink-0 text-xs font-semibold opacity-70">{t("tables", { count: TABLE_COUNT.get(d.nr) ?? 0 })}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
