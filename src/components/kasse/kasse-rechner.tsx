"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { kasseCashOpen, kasseState } from "@/lib/actions/kasse";
import { deskNumber, euro, type KasseState, type KasseTier } from "@/lib/kasse";

const GIVEN = [500, 1000, 2000, 5000, 10000];

/**
 * Kassenrechner für die Tageskasse: nur Bargeld, nichts wird gespeichert.
 * Oben die Kategorie (Early Access, Regulär, Late Access), dann Tickets antippen, Summe und Rückgeld.
 * Die Eintrittskarte kommt von der Rolle. Ist an der Steuerung eine Wartenummer aufgerufen, wird sie hier abgeschlossen.
 */
export function KasseRechner({ eventId, rehearsal, tiers, initial, examplePrices = false }: { eventId: string; rehearsal: boolean; tiers: KasseTier[]; initial: KasseState; examplePrices?: boolean }) {
  const t = useTranslations("Rechner");
  const locale = useLocale();
  const [state, setState] = useState(initial);
  const [tierKey, setTierKey] = useState(() => tiers.some((x) => x.key === initial.tier?.key) ? initial.tier!.key : tiers[0]?.key ?? "");
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [given, setGiven] = useState<number | null>(null);
  const [done, setDone] = useState<number | null>(null);
  // Kaufkontext: beim ersten Ticket festgelegt (0 = Direktkunde, sonst die Wartenummer) und erst nach Abschluss oder Leeren wieder frei.
  // So springt ein Korb nie auf eine andere Nummer, wenn die Steuerung währenddessen aufruft.
  const [ctx, setCtx] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [connected, setConnected] = useState(true);
  const [pending, start] = useTransition();
  const tier = tiers.find((x) => x.key === tierKey) ?? tiers[0];
  const lines = (tier?.items ?? []).filter((i) => counts[i.key] > 0).map((i) => ({ ...i, qty: counts[i.key] }));
  const total = lines.reduce((sum, l) => sum + l.cents * l.qty, 0);
  const persons = lines.reduce((sum, l) => sum + l.qty, 0);
  const change = given === null ? null : given - total;
  const called = state.next;
  const customer = ctx ?? called ?? 0;
  const enough = persons > 0 && given !== null && given >= total;
  const staleNumber = ctx !== null && ctx > 0 && called !== ctx;

  const refresh = useCallback(async () => {
    const next = await kasseState({ event: eventId, rehearsal, at: null });
    setConnected(!("error" in next));
    if (!("error" in next)) setState(next);
  }, [eventId, rehearsal]);

  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) void refresh().catch(() => setConnected(false)); }, 2500);
    return () => clearInterval(id);
  }, [refresh]);

  function add(key: string, delta: number) {
    setDone(null); setError("");
    if (pending) return;
    if (ctx === null && delta > 0) setCtx(called ?? 0);
    const next = { ...counts, [key]: Math.max(0, Math.min(50, (counts[key] ?? 0) + delta)) };
    setCounts(next);
    // Letztes Ticket entfernt: Korb ist leer, Kunde wieder frei
    if (Object.values(next).every((n) => !n)) { setCtx(null); setGiven(null); }
  }
  function reset() { setCounts({}); setGiven(null); setError(""); setCtx(null); }

  // Kunde mit Wartenummer hat bar bezahlt: Nummer abschließen, ohne Betrag
  function paid(number: number) {
    setError("");
    start(async () => {
      try {
        const res = await kasseCashOpen({ event: eventId, rehearsal, number });
        // Schon erledigt oder weitergeschaltet: nichts anderes abschließen, Korb bleibt stehen
        if ("error" in res) setError(res.error);
        else { reset(); setDone(number); }
        await refresh();
      } catch {
        setError("unavailable");
      }
    });
  }

  if (!tier) return <p className="card" role="alert">{t("noPrices")}</p>;

  return <section className="card space-y-3" aria-label={t("title")} data-testid="kasse-rechner">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h2 className="text-lg font-bold" data-testid="rechner-customer">{customer ? t("customer", { number: deskNumber(customer) }) : t("walkIn")}</h2>
        <p className="text-xs">{t("cashOnly")} · {t(state.deskOpen ? "deskOpen" : "deskClosed")}</p>
      </div>
    </div>
    {examplePrices && <p role="status" className="rounded-xl border-2 border-sun bg-sun/15 px-2 py-1 text-sm font-bold">{t("examplePrices")}</p>}
    {ctx === 0 && called !== null && <p role="status" className="rounded-xl border-2 border-sun bg-sun/15 px-2 py-1 text-sm font-bold" data-testid="rechner-waiting">{t("calledWhileDirect", { number: deskNumber(called) })}</p>}
    {staleNumber && <p role="alert" className="rounded-xl border-2 border-danger bg-danger/10 px-2 py-1 text-sm font-bold" data-testid="rechner-stale">{t("staleNumber", { number: deskNumber(ctx!) })}</p>}
    {!connected && <p className="error">{t("errors.unavailable")}</p>}
    {error && <p className="error" role="alert">{t.has(`errors.${error}`) ? t(`errors.${error}`) : t("errors.unavailable")}</p>}

    <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-night-2 p-1" role="group" aria-label={t("category")}>
      {tiers.map((x) => <button type="button" key={x.key} aria-pressed={x.key === tier.key}
        className={`${x.key === tier.key ? "btn-primary" : "btn-ghost"} min-h-12 px-1 text-sm leading-tight`}
        disabled={pending} onClick={() => { setTierKey(x.key); setGiven(null); setDone(null); }}>{x.label}</button>)}
    </div>

    <ul className="grid gap-1">
      {tier.items.map((i) => <li key={i.key} className="flex items-stretch gap-1">
        <button type="button" disabled={pending} onClick={() => add(i.key, 1)} className="btn-ghost min-h-12 flex-1 justify-between px-2 text-left">
          <span className="font-bold">{i.label} <small className="block font-normal">{i.age}</small></span><strong>{euro(i.cents, locale)}</strong>
        </button>
        <button type="button" className="btn-ghost min-h-12 min-w-12 px-2" aria-label={t("less", { name: i.label })}
          disabled={pending || !counts[i.key]} onClick={() => add(i.key, -1)}>−</button>
        <span className="w-7 self-center text-center text-lg font-bold tabular-nums" data-testid={`rechner-count-${i.key}`}>{counts[i.key] ?? 0}</span>
      </li>)}
    </ul>

    <div className="flex items-end justify-between gap-2 border-t border-line pt-2">
      <div>
        <p className="text-xs font-bold">{t("total")}</p>
        <strong className="text-3xl tabular-nums" data-testid="rechner-total">{euro(total, locale)}</strong>
        <small className="block">{t("persons", { persons })}</small>
      </div>
      <button type="button" className="btn-ghost min-h-11" disabled={pending || (!persons && given === null && ctx === null)} onClick={reset}>{t("reset")}</button>
    </div>

    {persons > 0 && <div className="space-y-2" role="group" aria-label={t("given")}>
      <p className="text-sm font-bold">{t("given")}</p>
      <div className="grid grid-cols-3 gap-1 sm:grid-cols-6">
        <button type="button" aria-pressed={given === total} className={`${given === total ? "btn-primary" : "btn-ghost"} min-h-11 px-1`} disabled={pending} onClick={() => setGiven(total)}>{t("exact")}</button>
        {GIVEN.map((c) => <button type="button" key={c} aria-pressed={given === c} className={`${given === c ? "btn-primary" : "btn-ghost"} min-h-11 px-1`} disabled={pending}
          onClick={() => setGiven(c)}>{euro(c, locale)}</button>)}
      </div>
      <label className="block text-sm">{t("givenOther")}
        <input type="number" inputMode="decimal" disabled={pending} min="0" step="0.01" className="input mt-1" value={given === null || GIVEN.includes(given) || given === total ? "" : String(given / 100)}
          onChange={(e) => { const v = Math.round(parseFloat(e.target.value.replace(",", ".")) * 100); setGiven(Number.isFinite(v) && v >= 0 ? v : null); }} />
      </label>
      {change !== null && (change >= 0
        ? <p className="rounded-xl border-2 border-ok bg-ok/15 px-3 py-2 text-2xl font-black" role="status" data-testid="rechner-change">{t("change", { amount: euro(change, locale) })}</p>
        : <p className="rounded-xl border-2 border-danger bg-danger/10 px-3 py-2 text-xl font-black" role="status" data-testid="rechner-change">{t("missing", { amount: euro(-change, locale) })}</p>)}
    </div>}

    {persons > 0 && <button type="button" className="btn-primary min-h-12 w-full" disabled={!enough || pending || (customer > 0 && (!connected || staleNumber))}
      onClick={() => customer > 0 ? paid(customer) : (reset(), setDone(0))}>{customer > 0 ? t("paidNumber", { number: deskNumber(customer) }) : t("nextCustomer")}</button>}
    {persons > 0 && !enough && <p className="text-xs" data-testid="rechner-need-given">{t("needGiven")}</p>}
    {done !== null && <p className="rounded-xl border-2 border-ok bg-ok/15 px-3 py-2 text-sm font-bold" role="status" data-testid="rechner-done">
      {done ? t("paidDone", { number: deskNumber(done) }) : t("nextDone")}</p>}
    <p className="text-xs text-cream/75">{t("hint")}</p>
  </section>;
}
