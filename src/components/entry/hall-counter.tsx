"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { hallChange, hallSet, hallState } from "@/lib/actions/kasse";
import type { KasseHall } from "@/lib/kasse";

/** Ab diesem Anteil der Höchstzahl warnt der Zähler */
export const HALL_WARN = 0.9;

/** Hallenzähler: Personen drinnen. Am Eingang +1, am Ausgang −1. Alle Geräte sehen denselben Stand. */
export function HallCounter({ event, rehearsal, admin, big = false }: { event: string; rehearsal: boolean; admin: boolean; big?: boolean }) {
  const t = useTranslations("Hall");
  const [hall, setHall] = useState<KasseHall | null>(null);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<{ inside: string; capacity: string } | null>(null);
  const [pending, start] = useTransition();
  const busy = useRef(false);
  const load = useCallback(async () => {
    if (busy.current) return;
    const res = await hallState({ event, rehearsal }).catch(() => ({ error: "unavailable" }));
    if (busy.current) return;
    if ("error" in res) setError(res.error); else { setHall(res); setError(""); }
  }, [event, rehearsal]);
  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const poll = setInterval(() => { if (!document.hidden) void load(); }, 4000);
    return () => { clearTimeout(first); clearInterval(poll); };
  }, [load]);

  function change(delta: number) {
    // Sofort anzeigen, der Server bestätigt gleich danach
    setHall((h) => h && { ...h, inside: Math.max(0, h.inside + delta) });
    busy.current = true;
    start(async () => {
      const res = await hallChange({ event, rehearsal, delta }).catch(() => ({ error: "unavailable" }));
      busy.current = false;
      if ("error" in res) { setError(res.error); await load(); } else { setHall(res); setError(""); }
    });
  }
  function save() {
    if (!edit) return;
    const inside = Number(edit.inside), capacity = edit.capacity.trim() ? Number(edit.capacity) : null;
    if (!Number.isInteger(inside) || inside < 0 || (capacity !== null && (!Number.isInteger(capacity) || capacity < 1))) { setError("invalid"); return; }
    start(async () => {
      const res = await hallSet({ event, rehearsal, inside, capacity }).catch(() => ({ error: "unavailable" }));
      if ("error" in res) setError(res.error); else { setHall(res); setEdit(null); setError(""); }
    });
  }

  const share = hall?.capacity ? hall.inside / hall.capacity : 0;
  const level = !hall?.capacity ? "none" : share >= 1 ? "full" : share >= HALL_WARN ? "warn" : "ok";
  const step = (delta: number) => <button key={delta} type="button" disabled={!hall}
    className={`${delta > 0 ? "btn-primary" : "btn-ghost"} ${big ? "min-h-24 text-4xl" : "min-h-12 text-xl"} font-black tabular-nums`}
    aria-label={t(delta > 0 ? "in" : "out", { count: Math.abs(delta) })} onClick={() => change(delta)}>{delta > 0 ? `+${delta}` : `−${-delta}`}</button>;

  return <section className="card space-y-3" aria-label={t("title")} data-testid="hall-counter">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-xl font-bold">{t("title")}</h2>
      {hall && <p className={`${big ? "text-5xl" : "text-3xl"} font-black tabular-nums`} data-testid="hall-inside" data-level={level}>
        {hall.inside}{hall.capacity ? <span className="text-cream/60"> / {hall.capacity}</span> : null}</p>}
    </div>
    {hall?.capacity ? <div className="h-3 overflow-hidden rounded-full bg-night-2" aria-hidden>
      <i className={`block h-full ${level === "ok" ? "bg-ok" : level === "warn" ? "bg-sun" : "bg-danger"}`} style={{ width: `${Math.min(100, share * 100)}%` }} /></div> : null}
    {level === "warn" && <p role="status" className="rounded-xl border-2 border-sun bg-sun/15 px-3 py-2 font-bold">{t("warn", { left: hall!.capacity! - hall!.inside })}</p>}
    {level === "full" && <p role="alert" className="rounded-xl border-2 border-danger bg-danger/15 px-3 py-2 font-bold">{t("full")}</p>}
    <div className="grid grid-cols-2 gap-2">{step(1)}{step(-1)}</div>
    <div className="grid grid-cols-4 gap-2">{[5, 10, -5, -10].map((d) => <button key={d} type="button" disabled={!hall} className="btn-ghost min-h-11 tabular-nums"
      aria-label={t(d > 0 ? "in" : "out", { count: Math.abs(d) })} onClick={() => change(d)}>{d > 0 ? `+${d}` : `−${-d}`}</button>)}</div>
    <p className="text-sm text-cream/75">{t("help")}</p>
    {error && <p role="alert" className="error">{t.has(`errors.${error}`) ? t(`errors.${error}`) : t("errors.unavailable")}</p>}
    {admin && hall && (edit ? <div className="flex flex-wrap items-end gap-2">
      <label className="w-28"><span className="label">{t("inside")}</span><input className="input" type="number" min={0} value={edit.inside} onChange={(e) => setEdit({ ...edit, inside: e.target.value })} /></label>
      <label className="w-28"><span className="label">{t("capacity")}</span><input className="input" type="number" min={1} value={edit.capacity} onChange={(e) => setEdit({ ...edit, capacity: e.target.value })} /></label>
      <button type="button" className="btn-primary min-h-11" disabled={pending} onClick={save}>{t("save")}</button>
      <button type="button" className="btn-ghost min-h-11" onClick={() => setEdit(null)}>{t("cancel")}</button>
    </div> : <button type="button" className="btn-ghost min-h-11" onClick={() => setEdit({ inside: String(hall.inside), capacity: hall.capacity ? String(hall.capacity) : "" })}>{t("edit")}</button>)}
  </section>;
}
