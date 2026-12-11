"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  FLOOR_AREAS,
  FLOOR_BADGES,
  FLOOR_DEALERS,
  FLOOR_MARKERS,
  FLOOR_PATH,
  FLOOR_TABLES,
  FLOOR_VIEWBOX,
} from "@/lib/event-floor-plan";

const FLOOR_WIDTH = Number(FLOOR_VIEWBOX.split(" ")[2]);
const TABLE_FILL = { purple: "#653aa5", red: "#d84b60", lime: "#b9ed74" } as const;

/** Wie viele Tische hat jeder Stand? */
const TABLE_COUNT = FLOOR_TABLES.reduce((m, t) => (t.nr ? m.set(t.nr, (m.get(t.nr) ?? 0) + 1) : m), new Map<number, number>());

/**
 * Ausstellerplan mit allen Händlertischen. Händler in der Liste antippen: seine Tische leuchten im Plan auf.
 * Stand im Plan antippen: der Händler wird in der Liste markiert.
 */
export function EventFloorPlan() {
  const t = useTranslations("FloorPlan");
  const [active, setActive] = useState<number | null>(null);
  const toggle = (nr: number) => setActive((cur) => (cur === nr ? null : nr));
  const activeDealer = FLOOR_DEALERS.find((d) => d.nr === active);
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
    <section id="hallenplan" aria-labelledby="hallenplan-titel" className="card scroll-mt-24 space-y-4 p-4 sm:p-6">
      <div>
        <h2 id="hallenplan-titel" className="text-3xl">{t("title")}</h2>
        <p className="text-sm text-cream/80">{t("hint")}</p>
        <p className="text-xs text-cream/70 sm:hidden">{t("swipe")}</p>
      </div>

      <div ref={scroller} className="overflow-x-auto rounded-xl border-2 border-ink bg-[#fbf8f3] p-1 sm:p-2">
        <svg viewBox={FLOOR_VIEWBOX} className="block h-auto w-full min-w-[640px]" role="img" aria-label={t("alt")}>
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
                fill={on ? "#ffd23f" : TABLE_FILL[tb.color]}
                stroke={on ? "#120d17" : "#fff"}
                strokeWidth={on ? 2 : 0.8}
                opacity={dim ? 0.35 : 1}
                className={tb.nr ? "cursor-pointer" : undefined}
                onClick={tb.nr ? () => toggle(tb.nr!) : undefined}
              >
                {dealer && <title>{`${dealer.nr} · ${dealer.name}`}</title>}
              </rect>
            );
          })}
          {FLOOR_BADGES.map(([nr, x, y]) => {
            const on = nr === active;
            return (
              <g key={`${nr}-${x}`} transform={`translate(${x} ${y})`} className="cursor-pointer" onClick={() => toggle(nr)}>
                <rect x="-11" y="-8" width="22" height="16" rx="5" fill={on ? "#ffd23f" : "#fff"} stroke="#120d17" strokeWidth={on ? 2 : 1.2} />
                <text textAnchor="middle" dominantBaseline="central" fill="#120d17" fontSize="10.5" fontWeight="900" fontFamily="system-ui, sans-serif">{nr}</text>
              </g>
            );
          })}
        </svg>
      </div>

      <p aria-live="polite" className="min-h-6 text-sm font-bold">
        {activeDealer ? t("selected", { nr: activeDealer.nr, name: activeDealer.name, count: TABLE_COUNT.get(activeDealer.nr) ?? 0 }) : t("tapHint")}
      </p>

      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {FLOOR_DEALERS.map((d) => {
          const on = d.nr === active;
          return (
            <li key={d.nr}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => toggle(d.nr)}
                className={`flex w-full items-center gap-2 rounded-lg border-2 px-2 py-1.5 text-left text-sm font-bold transition ${on ? "border-ink bg-sun text-[#120d17]" : "border-line bg-night-2 hover:border-brand/60"}`}
              >
                <span className="grid h-6 min-w-8 place-items-center rounded-md bg-brand px-1 text-xs font-black text-on-brand">{d.nr}</span>
                <span className="min-w-0 flex-1 truncate">{d.name}</span>
                <span className="shrink-0 text-xs font-semibold opacity-70">{t("tables", { count: TABLE_COUNT.get(d.nr) ?? 0 })}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
