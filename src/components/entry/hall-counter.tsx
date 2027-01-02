"use client";
import { readHallState as hallState } from "@/lib/team-state-client";

import { useCallback, useEffect, useRef, useState, useTransition, type RefObject } from "react";
import { useLocale, useTranslations } from "next-intl";
import { hallJoin, hallScan, hallSet, hallTickMany } from "@/lib/actions/kasse";
import type { HallStation, KasseHall } from "@/lib/kasse";
import { HallReadOrder, hallStatus, type HallClock } from "@/lib/hall";
import {useHallTicks} from "./use-hall-ticks";
import {withOwnTaps,type HallDelta,type HallTick} from "@/lib/hall-ticks";

type Place = HallStation | "scan";
type Fail = { error: string };
type Run = (job: () => Promise<KasseHall | Fail>) => Promise<KasseHall | Fail>;

/**
 * Alle drei Sekunden ein reiner lesender Request. Der sparsame 25s-Heartbeat und bestätigte
 * Zählstapel melden Aktivität. Eigene Tipps zeigt das zählende Handy sofort mit an; gespeichert gilt nur der Serverstand.
 */
function useHall(event: string, rehearsal: boolean, station: HallStation | null, localPending: RefObject<boolean>) {
  const [hall, setHall] = useState<KasseHall | null>(null);
  const [error, setError] = useState("");
  const open = useRef(0);
  const order = useRef(new HallReadOrder());
  const queued = useRef<Promise<unknown>>(Promise.resolve());
  const reading = useRef(false);
  const heartbeat = useRef<{station:HallStation|null;at:number}>({station:null,at:0});
  // Zeitpunkt der letzten erfolgreichen Antwort (Gerätezeit) und ein Takt, damit die Anzeige auch ohne Antwort weiter altert
  const [gotAt, setGotAt] = useState(0);
  const [now, setNow] = useState(0);
  useEffect(() => {
    const beat = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(beat);
  }, []);
  // Fehler einer Aktion (z. B. Korrektur abgelehnt) bleibt stehen, bis die nächste Aktion kommt; das Nachladen löscht ihn nicht.
  const sticky = useRef(false);
  const take = useCallback((res: KasseHall | Fail, action = false) => {
    if ("error" in res) { setError(res.error); sticky.current = action; } else { setHall(res); setGotAt(Date.now()); if (action || !sticky.current) setError(""); }
  }, []);
  const load = useCallback(async () => {
    if (open.current || reading.current || localPending.current) return;
    reading.current = true;
    const token = order.current.begin();
    const join=!!station&&(heartbeat.current.station!==station||Date.now()-heartbeat.current.at>=25000);
    const res = await (join ? hallJoin({ event, rehearsal, station }) : hallState({ event, rehearsal })).catch(() => ({ error: "unavailable" }));
    if(join&&!("error" in res))heartbeat.current={station,at:Date.now()};
    reading.current = false;
    if (!open.current && !localPending.current && order.current.accepts(token)) take(res);
  }, [event, rehearsal, station, take, localPending]);
  useEffect(() => {
    const readOrder = order.current;
    heartbeat.current={station:null,at:0};
    const first = setTimeout(() => void load(), 0);
    const poll = setInterval(() => { if (!document.hidden) void load(); }, 3000);
    return () => { readOrder.action(); clearTimeout(first); clearInterval(poll); };
  }, [load]);
  const run: Run = useCallback(async (job) => {
    order.current.action();
    open.current++;
    // Serialize writes from the same device, while keeping rapid taps responsive.
    const next = queued.current.then(() => job()).catch(() => ({ error: "unavailable" }));
    queued.current = next;
    const res = await next;
    open.current--;
    if (!open.current || "error" in res) take(res, true);
    if(station&&!("error" in res)&&res.mine===station)heartbeat.current={station,at:Date.now()};
    if ("error" in res) await load();
    return res;
  }, [load, take, station]);
  const clock = { sinceMs: gotAt && now > gotAt ? now - gotAt : 0 };
  return { hall, error, setError, run, clock };
}

const minutesAgo = (at: string | null | undefined, now: string | undefined) =>
  at ? Math.max(0, Math.round(((now ? Date.parse(now) : Date.now()) - Date.parse(at)) / 60000)) : null;

/** Zentrale Übersicht: Belegung, woraus sie sich zusammensetzt, wer gerade zählt. Admins korrigieren hier. */
function Overview({ event, rehearsal, hall, clock, admin, big, compact = false, run, setError }: {
  event: string; rehearsal: boolean; hall: KasseHall; clock: HallClock; admin: boolean; big: boolean; compact?: boolean; run: Run; setError: (e: string) => void;
}) {
  const t = useTranslations("Hall");
  const g = useTranslations("HallGuest");
  const [edit, setEdit] = useState<{ inside: string; originalInside: string; capacity: string } | null>(null);
  const [pending, start] = useTransition();
  const locale = useLocale();
  const { level, share, age, sure: scanSure, offline } = hallStatus(hall, clock);
  const sure = scanSure && hall.paidWait != null;
  const scanTime = hall.scannedAt && new Date(hall.scannedAt).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
  const people = hall.people ?? [];
  const live = people.filter((p) => p.active).length;

  function save() {
    if (!edit) return;
    const inside = edit.inside === edit.originalInside ? null : Number(edit.inside), capacity = edit.capacity.trim() ? Number(edit.capacity) : null;
    if ((inside !== null && (!edit.inside.trim() || !Number.isInteger(inside) || inside < 0)) || (capacity !== null && (!Number.isInteger(capacity) || capacity < 1))) { setError("invalid"); return; }
    start(async () => {
      const res = await run(() => hallSet({ event, rehearsal, inside, capacity }));
      if (!("error" in res)) setEdit(null);
    });
  }

  return <div className="space-y-3" data-testid="hall-overview">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <p className="label">{t("now")}</p>
      <p className={`${big ? "text-6xl" : "text-4xl"} font-black tabular-nums`} data-testid="hall-inside" data-level={level} data-sure={sure}>
        {hall.inside}{hall.capacity ? <span className="text-cream/60"> / {hall.capacity}</span> : null}</p>
    </div>
    {hall.people && <p className={`-mt-2 text-sm font-bold ${sure ? "text-cream/75" : "text-danger"}`} data-testid="hall-estimate">
      {scanTime ? t("estimate", { time: scanTime }) : t("estimateNone")}</p>}
    {hall.capacity ? <div className="h-3 overflow-hidden rounded-full bg-night-2" aria-hidden>
      <i className={`block h-full ${level === "full" ? "bg-danger" : level === "warn" ? "bg-sun" : sure || !hall.people ? "bg-ok" : "bg-cream/40"}`} style={{ width: `${Math.min(100, share * 100)}%` }} /></div> : null}
    {level === "warn" && <p role="status" className="rounded-xl border-2 border-sun bg-sun/15 px-3 py-2 font-bold">{t("warn", { left: hall.capacity! - hall.inside })}</p>}
    {level === "full" && <p role="alert" className="rounded-xl border-2 border-danger bg-danger/15 px-3 py-2 font-bold">{t("full")}</p>}

    {hall.people ? <>
      <details className="rounded-xl border border-line px-3 py-2" open={!compact}>
        <summary className="cursor-pointer font-bold">{t("sumTotal")} · {hall.inside}</summary>
      <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 rounded-xl border border-line px-3 py-2 tabular-nums" data-testid="hall-sum">
        <dt>{t("sumScanned")}{hall.scannedAt && <small className="block text-cream/70">{t("scannedWhen", { minutes: age ?? 0, name: hall.scannedBy ?? "?" })}</small>}</dt>
        <dd className="text-right font-extrabold">{hall.scanned ?? "–"}</dd>
        <dt>{t("sumPaidWait")}</dt><dd className="text-right font-extrabold">+{hall.paidWait ?? "–"}</dd>
        <dt>{t("sumBand")}</dt><dd className="text-right font-extrabold">+{hall.band ?? 0}</dd>
        <dt>{t("sumOut")}</dt><dd className="text-right font-extrabold">−{hall.out ?? 0}</dd>
        {!!hall.correction && <><dt>{t("sumCorrection")}</dt><dd className="text-right font-extrabold">{hall.correction > 0 ? `+${hall.correction}` : `−${-hall.correction}`}</dd></>}
        <dt className="border-t border-line pt-1 font-bold">{t("sumTotal")}</dt><dd className="border-t border-line pt-1 text-right font-black">{hall.inside}</dd>
      </dl>
      </details>
      {hall.paidWait == null && <p role="alert" className="rounded-xl border-2 border-danger bg-danger/10 px-3 py-2 text-sm font-bold">{t("paidWaitMissing")}</p>}
      {!scanSure && <p role="status" className="rounded-xl border-2 border-danger bg-danger/10 px-3 py-2 text-sm font-bold" data-testid="hall-scan-old">
        {offline ? t("offline", { seconds: Math.floor(clock.sinceMs / 1000) }) : hall.scanned == null ? t("scanMissing") : t("scanOld", { minutes: age ?? 0 })}</p>}
      <p className="text-sm text-cream/75" data-testid="hall-release">{t("releaseHint")}</p>
      {!!hall.sold && <p className="text-sm text-cream/75">{t("sold", { count: hall.sold })}</p>}
      <details className="rounded-xl border border-line px-3 py-2" open={!compact}>
        <summary className="cursor-pointer text-sm font-bold">{t("liveTitle", { count: live })}</summary>
        {people.length ? <ul className="space-y-1 text-sm" data-testid="hall-people">{people.map((p) => <li key={p.id} className="flex items-center gap-2">
          <i className={`inline-block size-2.5 shrink-0 rounded-full ${p.active ? "bg-ok" : "bg-line"}`} aria-hidden />
          <span className="font-bold">{p.name}</span>
          <span className="text-cream/75">{p.active && p.station ? (p.guest && p.place ? g(`places.${p.place}`) : t(`station.${p.station}`)) : t("notCounting")}</span>
          <span className="ml-auto tabular-nums">{[p.band ? `+${p.band}` : "", p.out ? `−${p.out}` : ""].filter(Boolean).join(" · ")}</span>
        </li>)}</ul> : <p className="text-sm text-cream/75">{t("nobody")}</p>}
      </details>
    </> : <p className="text-sm font-bold text-danger">{t("errors.missing")}</p>}

    {admin && edit && edit.inside !== edit.originalInside && !sure && hall.people && <p className="text-sm font-bold" data-testid="hall-fix-wait">{t("fixWait")}</p>}
    {admin && (edit ? <div className="flex flex-wrap items-end gap-2">
      <label className="w-28"><span className="label">{t("inside")}</span><input className="input" type="number" min={0} value={edit.inside} onChange={(e) => setEdit({ ...edit, inside: e.target.value })} /></label>
      <label className="w-28"><span className="label">{t("capacity")}</span><input className="input" type="number" min={1} value={edit.capacity} onChange={(e) => setEdit({ ...edit, capacity: e.target.value })} /></label>
      <button type="button" className="btn-primary min-h-11" disabled={pending} onClick={save}>{t("save")}</button>
      <button type="button" className="btn-ghost min-h-11" onClick={() => { setEdit(null); setError(""); }}>{t("cancel")}</button>
    </div> : <button type="button" className="btn-ghost min-h-11" onClick={() => setEdit({ inside: String(hall.inside), originalInside: String(hall.inside), capacity: hall.capacity ? String(hall.capacity) : "" })}>{t("edit")}</button>)}
  </div>;
}

/** Stand des Ticketscanners nachtragen: immer die Gesamtzahl, nicht den Zuwachs */
function ScanForm({ event, rehearsal, hall, run }: { event: string; rehearsal: boolean; hall: KasseHall; run: Run }) {
  const t = useTranslations("Hall");
  const [value, setValue] = useState("");
  const [saved, setSaved] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const n = Number(value);
  const valid = value.trim() !== "" && Number.isInteger(n) && n >= 0 && n <= 100000;
  const lower = valid && hall.scanned != null && n < hall.scanned;
  return <form className="space-y-2" data-testid="hall-scan" onSubmit={(e) => {
    e.preventDefault();
    if (!valid) return;
    setSaved(null);
    start(async () => { const res = await run(() => hallScan({ event, rehearsal, scanned: n })); if (!("error" in res)) { setValue(""); setSaved(n); } });
  }}>
    <label className="block"><span className="label">{t("scanLabel")}</span>
      <input className="input text-2xl font-black tabular-nums" type="number" inputMode="numeric" min={0} max={100000} value={value}
        placeholder={hall.scanned != null ? String(hall.scanned) : "0"} onChange={(e) => { setValue(e.target.value); setSaved(null); }} /></label>
    <p className="text-sm text-cream/75">{t("scanHelp")}</p>
    {lower && <p className="text-sm font-bold text-danger">{t("scanLower", { before: hall.scanned! })}</p>}
    <button type="submit" className="btn-primary min-h-12 w-full" disabled={pending || !valid}>{t("scanSave")}</button>
    {saved !== null && hall.scanned === saved && <p role="status" className="font-bold text-ok">{t("scanSaved", { scanned: saved, inside: hall.inside })}</p>}
    {!!hall.scans?.length && <ul className="text-sm text-cream/75">{hall.scans.map((s, i) => <li key={i} className="tabular-nums">
      {t("scanEntry", { scanned: s.scanned, name: s.by, minutes: minutesAgo(s.at, hall.serverNow) ?? 0 })}</li>)}</ul>}
  </form>;
}

const storeKey = (event: string, rehearsal: boolean) => `tc-hall-place:${event}:${rehearsal ? "probe" : "live"}`;

/**
 * Hallenzähler. Ohne station: nur die zentrale Übersicht (Einlasssteuerung) mit Scanner-Feld.
 * Mit station (Handyseite): erst die Zählstelle wählen, dann live zählen. Mehrere Geräte pro Zählstelle gehen.
 */
export function HallCounter({ event, rehearsal, admin, station = false, compact = !station }: { event: string; rehearsal: boolean; admin: boolean; station?: boolean; compact?: boolean }) {
  const t = useTranslations("Hall");
  const [place, setPlace] = useState<Place | null>(null);
  const counting = place === "band" || place === "out" ? place : null;
  const localPending=useRef(false);
  const { hall, error, setError, run, clock } = useHall(event, rehearsal, counting, localPending);
  const [changing, start] = useTransition();
  const actor=hall?.me;
  const scope=counting&&actor?`team:${event}:${rehearsal?"probe":"live"}:${actor}:${counting}`:null;
  const sendBatch=useCallback(async(ops:HallTick[])=>{
    if(!counting||!actor)return {error:"invalid"};
    const r=await run(()=>hallTickMany({event,rehearsal,actor,station:counting,ops}));
    if("error" in r)return r;
  },[counting,event,rehearsal,actor,run]);
  const ticks=useHallTicks(scope,sendBatch,localPending);
  // Anzeige sofort beim Tippen; alle Prüfungen und Korrekturen rechnen weiter mit dem bestätigten Stand
  // Nach dem Neuladen ist offen, ob alte Tipps schon gebucht sind: dann die Halle nur mit dem bestätigten Stand zeigen
  const shown=hall&&counting&&!ticks.restored?withOwnTaps(hall,counting,ticks.shown):hall;

  // Gewählte Zählstelle merken, damit ein Neuladen nicht aus der Zählung wirft
  useEffect(() => {
    if (!station) return;
    let saved:string|null=null;try{saved=localStorage.getItem(storeKey(event,rehearsal));}catch{/* counting queue shows storage error if unavailable */}
    if (saved === "band" || saved === "out" || saved === "scan") { const id = setTimeout(() => setPlace(saved), 0); return () => clearTimeout(id); }
  }, [event, rehearsal, station]);
  function choose(next: Place | null) {
    if(localPending.current||changing)return;
    try{if(next)localStorage.setItem(storeKey(event,rehearsal),next);else localStorage.removeItem(storeKey(event,rehearsal));}catch{/* see queue warning */}
    if (counting && next !== counting) start(async () => { await run(() => hallJoin({ event, rehearsal, station: null })); });
    setPlace(next);
  }
  function tick(delta:HallDelta) {
    if(!counting||!ticks.ready||hall?.mine!==counting||changing)return;
    if(ticks.enqueue(delta,mineCount))navigator.vibrate?.(15);
  }

  const mineCount = counting && hall?.people ? (hall.people.find((p) => p.id === hall.me)?.[counting] ?? 0) : 0;
  const others = counting && hall?.people ? hall.people.filter((p) => p.active && p.station === counting && p.id !== hall.me) : [];
  const errorText = error && !(ticks.count && error==="unavailable") && (t.has(`errors.${error}`) ? t(`errors.${error}`) : t("errors.unavailable"));

  if (!station) return <section className="card space-y-3" aria-label={t("title")} data-testid="hall-counter">
    <h2 className="text-xl font-bold">{t("title")}</h2>
    {hall ? <Overview event={event} rehearsal={rehearsal} hall={hall} clock={clock} admin={admin} big={false} compact={compact} run={run} setError={setError} /> : !error && <p className="text-sm">…</p>}
    {hall?.people && <details className="rounded-xl border border-line px-3 py-2">
      <summary className="cursor-pointer font-bold">{t("scanTitle")}</summary>
      <div className="mt-2"><ScanForm event={event} rehearsal={rehearsal} hall={hall} run={run} /></div>
    </details>}
    {errorText && <p role="alert" className="error">{errorText}</p>}
  </section>;

  return <div className="space-y-3" data-testid="hall-counter">
    {/* Kurz oben: so voll ist es gerade */}
    {shown && <div className="card flex items-baseline justify-between gap-2 py-3" data-testid="hall-top">
      <span className="font-bold">{t("now")}{ticks.late&&<small className="block text-danger" data-testid="hall-provisional">{t("provisional")}</small>}</span>
      <b className="text-3xl font-black tabular-nums" data-testid="hall-inside">{shown.inside}{shown.capacity ? <span className="text-cream/60"> / {shown.capacity}</span> : null}</b>
    </div>}
    {hall?.people && hall.paidWait == null && <p role="alert" className="rounded-xl border-2 border-danger bg-danger/10 p-2 text-sm font-bold">{t("paidWaitMissing")}</p>}

    {!place && <section className="card space-y-2" aria-label={t("chooseTitle")}>
      <h2 className="text-xl font-bold">{t("chooseTitle")}</h2>
      <p className="text-sm text-cream/75">{t("chooseHelp")}</p>
      {(["band", "out", "scan"] as const).map((p) => <button key={p} type="button" className="btn-ghost block min-h-16 w-full px-4 py-2 text-left" disabled={changing} onClick={() => choose(p)}>
        <span className="block text-lg font-extrabold">{t(`place.${p}`)}</span>
        <span className="block text-sm font-normal normal-case">{t(`placeHelp.${p}`)}</span>
      </button>)}
    </section>}

    {counting && <section className="card space-y-3" aria-label={t(`place.${counting}`)} data-testid="hall-station" data-station={counting}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">{t(`place.${counting}`)}</h2>
        <button type="button" className="btn-ghost min-h-11 text-sm" disabled={!!ticks.count||changing} onClick={() => choose(null)}>{t("leave")}</button>
      </div>
      <p className="text-sm text-cream/75">{t(`placeHelp.${counting}`)}</p>
      <button type="button" className={`${counting === "band" ? "btn-primary" : "btn-danger"} min-h-48 w-full touch-manipulation select-none text-7xl font-black tabular-nums`} disabled={!hall?.people||!ticks.ready||hall.mine!==counting||changing}
        aria-label={t(counting === "band" ? "tickIn" : "tickOut")} onClick={() => tick(1)}>+1</button>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn-ghost min-h-14 touch-manipulation select-none text-xl font-black" disabled={!hall?.people||!ticks.ready||hall.mine!==counting||changing} aria-label={t(counting === "band" ? "tickInMany" : "tickOutMany", { count: 5 })} onClick={() => tick(5)}>+5</button>
        <button type="button" className="btn-ghost min-h-14 touch-manipulation select-none text-base font-bold" disabled={!hall?.people||!ticks.ready||hall.mine!==counting||changing||ticks.restored||mineCount+ticks.delta<1} onClick={() => tick(-1)}>{t("undo")}</button>
      </div>
      <p className="text-lg font-bold tabular-nums" data-testid="hall-mine">{t("mine", { count: mineCount+ticks.shown })}</p>
      <p className="text-sm text-cream/75" data-testid="hall-saving" data-saved={!ticks.count}>{ticks.count?t("saving"):t("saved")}</p>
      {ticks.late && <div role="status" className="rounded-xl border-2 border-sun bg-sun/15 p-3 font-bold" data-testid="hall-pending">
        <p>{t("batchPending",{count:ticks.count,delta:ticks.delta})}</p><p className="text-sm">{t(ticks.restored?"batchRestoredHint":ticks.error?"batchRetryHint":"batchWaitHint")}</p>
        {ticks.error&&<button type="button" className="btn-ghost min-h-11 w-full" onClick={ticks.retry}>{t("batchRetry")}</button>}
      </div>}
      {ticks.storageWarning&&<p role="alert" className="error">{t("batchStorage")}</p>}
      <p className="text-sm text-cream/75">{others.length ? t("others", { names: others.map((p) => p.name).join(", ") }) : t("alone")}</p>
    </section>}

    {place === "scan" && hall && <section className="card space-y-3" aria-label={t("place.scan")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">{t("place.scan")}</h2>
        <button type="button" className="btn-ghost min-h-11 text-sm" disabled={!!ticks.count||changing} onClick={() => choose(null)}>{t("leave")}</button>
      </div>
      {hall.people ? <ScanForm event={event} rehearsal={rehearsal} hall={hall} run={run} /> : <p className="text-sm font-bold text-danger">{t("errors.missing")}</p>}
    </section>}

    {errorText && <p role="alert" className="error">{errorText}</p>}

    {shown && <details className="card" open={!place}>
      <summary className="cursor-pointer text-lg font-bold">{t("overviewTitle")}</summary>
      <div className="mt-3"><Overview event={event} rehearsal={rehearsal} hall={shown} clock={clock} admin={admin&&!ticks.count} big run={run} setError={setError} /></div>
    </details>}
  </div>;
}

