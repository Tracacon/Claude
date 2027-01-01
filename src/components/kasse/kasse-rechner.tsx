"use client";
/* eslint-disable @next/next/no-img-element -- locally generated QR */

import { useCallback, useEffect, useState, useTransition, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import QRCode from "qrcode";
import {entryWaitIssue} from "@/lib/actions/entry-wait";
import {entryRange} from "@/lib/entry-wait";
import {issueAttempt,type IssueAttempt} from "@/lib/issue-retry";
import { readKasseState as kasseState } from "@/lib/team-state-client";
import { kasseCashOpen } from "@/lib/actions/kasse";
import { activeKasseTier, cashierTier, cashTenderCents, deskNumber, euro, type CashTender, type KasseState, type KasseTier } from "@/lib/kasse";

const GIVEN = [500, 1000, 2000, 5000, 10000];

/**
 * Kassenrechner für die Tageskasse: nur Bargeld, nichts wird gespeichert.
 * Oben die Kategorie (Early Access, Regulär, Late Access), dann Tickets antippen, Summe und Rückgeld.
 * Die Eintrittskarte kommt von der Rolle. Ist an der Steuerung eine Wartenummer aufgerufen, wird sie hier abgeschlossen.
 */
export function KasseRechner({ eventId, rehearsal, tiers, initial, examplePrices = false, entryDigital=false,simplified=false }: { eventId: string; rehearsal: boolean; tiers: KasseTier[]; initial: KasseState; examplePrices?: boolean;entryDigital?:boolean;simplified?:boolean }) {
  const t = useTranslations("Rechner");
  const ew=useTranslations("EntryWait");
  const locale = useLocale();
  const [state, setState] = useState(initial);
  const hasLate16 = tiers.some(x => x.key === "late16");
  const [manualTier, setManualTier] = useState<string|null>(null);
  const [basketTier, setBasketTier] = useState<KasseTier|null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [tender, setTender] = useState<CashTender>(null);
  const given = cashTenderCents(tender);
  const [done, setDone] = useState<number | null>(null);
  const [entryResult,setEntryResult]=useState<{from:number|null;to:number|null;qr?:string;handoff?:string}|null>(null);
  const directRetry=useRef<IssueAttempt|null>(null);
  // Kaufkontext: beim ersten Ticket festgelegt (0 = Direktkunde, sonst die Wartenummer) und erst nach Abschluss oder Leeren wieder frei.
  // So springt ein Korb nie auf eine andere Nummer, wenn die Steuerung währenddessen aufruft.
  const [ctx, setCtx] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [connected, setConnected] = useState(true);
  const [pending, start] = useTransition();
  const active = activeKasseTier(tiers,state.tier?.key,state.berlinTime);
  const tier = cashierTier(tiers,state.tier?.key,state.berlinTime,manualTier,basketTier);
  const lines = (tier?.items ?? []).filter((i) => counts[i.key] > 0).map((i) => ({ ...i, qty: counts[i.key] }));
  const total = lines.reduce((sum, l) => sum + l.cents * l.qty, 0);
  const persons = lines.reduce((sum, l) => sum + l.qty, 0);
  const change = given === null ? null : given - total;
  const called = state.next;
  const customer = ctx ?? called ?? 0;
  const enough = persons > 0 && given !== null && given >= total;
  const cashAllowed = !simplified || connected && state.deskOpen && (rehearsal || state.controlEnabled && state.pricesConfirmed);
  const staleNumber = ctx !== null && ctx > 0 && called !== ctx;

  const refreshSerial = useRef(0);
  const invalidateRefresh = useCallback(() => { ++refreshSerial.current; }, []);
  const refresh = useCallback(async () => {
    const serial = ++refreshSerial.current;
    const next = await kasseState({ event: eventId, rehearsal, at: null }).catch(() => ({error:"unavailable"}));
    if (serial !== refreshSerial.current) return;
    setConnected(!("error" in next));
    if (!("error" in next)) setState(next);
  }, [eventId, rehearsal]);

  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) void refresh().catch(() => setConnected(false)); }, 2500);
    return () => { clearInterval(id); invalidateRefresh(); };
  }, [refresh,invalidateRefresh]);

  function add(key: string, delta: number) {
    setDone(null); setEntryResult(null); setError("");
    if (pending || simplified&&!cashAllowed&&delta>0) return;
    if (ctx === null && delta > 0 && tier) { setCtx(called ?? 0); setBasketTier(structuredClone(tier)); }
    const next = { ...counts, [key]: Math.max(0, Math.min(50, (counts[key] ?? 0) + delta)) };
    setCounts(next);
    // Letztes Ticket entfernt: Korb ist leer, Kunde wieder frei
    if (Object.values(next).every((n) => !n)) { forgetDirect(); setCtx(null); setTender(null); setBasketTier(null); setManualTier(null); }
  }
  const directKey = `tc.entry.direct.${eventId}.${rehearsal}`;
  function forgetDirect() { directRetry.current = null; try { sessionStorage.removeItem(directKey); } catch { /* Speicher gesperrt */ } }
  // Leeren heißt: nächster Kunde. Ein abgebrochener Versuch darf nie dessen Platz oder QR-Code werden.
  function reset() { forgetDirect(); setCounts({}); setTender(null); setError(""); setCtx(null); setBasketTier(null); setManualTier(null); }

  // Kunde mit Wartenummer hat bar bezahlt: Nummer abschließen, ohne Betrag
  function paid(number: number) {
    if(!cashAllowed)return;
    setError("");
    start(async () => {
      try {
        const res = await kasseCashOpen({ event: eventId, rehearsal, number,persons });
        // Schon erledigt oder weitergeschaltet: nichts anderes abschließen, Korb bleibt stehen
        if ("error" in res) setError(res.error);
        else { reset(); setDone(number); setEntryResult(res.entryFrom!=null&&res.entryTo!=null?{from:Number(res.entryFrom),to:Number(res.entryTo)}:null); }
        await refresh();
      } catch {
        setError("unavailable");
      }
    });
  }

  function paidDirect(){if(!cashAllowed)return;if(!entryDigital){reset();setDone(0);return;}setError("");start(async()=>{try{if(!directRetry.current)try{directRetry.current=JSON.parse(sessionStorage.getItem(directKey)??'null');}catch{};directRetry.current=issueAttempt(directRetry.current,persons);const p=directRetry.current;try{sessionStorage.setItem(directKey,JSON.stringify(p))}catch{};const r=await entryWaitIssue({event:eventId,rehearsal,...p,direct:true});if('error'in r){setError(r.error);if(r.error!=='unavailable'){forgetDirect();}return;}if(r.hasPlace||r.from!=null&&r.to!=null){const qr=await QRCode.toDataURL(`${window.location.origin}/${locale}/einlass/${eventId}${rehearsal?'?probe=1':''}#einlass=${p.handoff}`,{width:360,margin:4});setEntryResult({from:r.from,to:r.to,qr,handoff:p.handoff});}else setEntryResult(null);reset();setDone(0);}catch{setError('unavailable')}})}

  if(simplified&&!state.deskOpen&&!persons&&done===null&&!entryResult)return null;
  if (!tier) return <p className="card" role="alert">{t("noPrices")}</p>;

  return <section className="panel scroll-mt-16 space-y-1.5 p-2 max-[359px]:scroll-mt-14 sm:space-y-2 sm:p-3" aria-label={t("title")} data-testid="kasse-rechner">
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <h2 className="text-xl font-black max-[359px]:text-lg" data-testid="rechner-customer">{customer ? t("customer", { number: deskNumber(customer) }) : t("walkIn")}</h2>
      <p className="text-xs font-bold max-[359px]:text-[11px]">{t("cashOnly")}<span className="max-[359px]:hidden"> · {t(state.deskOpen ? "deskOpen" : "deskClosed")}<br/></span><span className="hidden max-[359px]:inline"> · </span><span data-testid="rechner-tariff" className="text-cream/85">{t(basketTier ? "tariffLocked" : manualTier ? "tariffManual" : "tariffActive", {time:tier.from})}</span></p>
    </div>
    {examplePrices && <p role="status" className="rounded-lg border border-sun bg-sun/15 px-2 py-1 text-xs font-bold">{t("examplePrices")}</p>}
    {ctx === 0 && called !== null && <p role="status" className="rounded-lg border border-sun bg-sun/15 px-2 py-1 text-sm font-bold" data-testid="rechner-waiting">{t("calledWhileDirect", { number: deskNumber(called) })}</p>}
    {staleNumber && <p role="alert" className="rounded-lg border-2 border-danger bg-danger/10 px-2 py-1 text-sm font-bold" data-testid="rechner-stale">{t("staleNumber", { number: deskNumber(ctx!) })}</p>}
    {simplified&&persons>0&&!cashAllowed&&<p role="alert" className="error">{t("cashPaused")}</p>}
    {!connected && <p className="error">{t("errors.unavailable")}</p>}
    {error && <p className="error" role="alert">{t.has(`errors.${error}`) ? t(`errors.${error}`) : t("errors.unavailable")}</p>}

    {/* The result belongs beside the customer, not below the former basket. */}
    {done !== null && <p className="rounded-lg border border-ok bg-ok/15 px-2 py-1 text-sm font-bold" role="status" data-testid="rechner-done">
      {done ? t("paidDone", { number: deskNumber(done) }) : t("nextDone")}</p>}
    {entryResult&&<div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border-2 border-brand p-2 text-center" data-testid="paid-entry-range">
      <div className="min-w-0 flex-1"><strong className="text-3xl">{entryRange(entryResult.from,entryResult.to)||ew("noNumber")}</strong><p className="text-sm">{ew("paymentLinked")}</p>{entryResult.handoff&&<code className="text-xs break-all">{entryResult.handoff}</code>}</div>
      {entryResult.qr&&<img className="w-36 max-w-full rounded-lg bg-white" src={entryResult.qr} alt={ew("qr")}/>}
    </div>}

    <div className="grid gap-1.5 md:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] md:gap-3" data-testid="rechner-workspace">
      {/* One ticket tile = one tap to add. The minus/count stay directly on that tile. */}
      <div className="min-w-0 space-y-1.5">
        <div className={`grid ${hasLate16?"grid-cols-4":"grid-cols-3"} gap-1 rounded-lg border border-line bg-night-2 p-0.5`} role="group" aria-label={t("category")}>
          {tiers.map((x) => <button type="button" key={x.key} aria-pressed={x.key === tier.key}
            className={`${x.key === tier.key ? "btn-primary" : "btn-ghost"} min-h-11 min-w-0 px-1 py-1 text-sm leading-tight break-words ${hasLate16?"max-[359px]:px-0.5 max-[359px]:text-[10px] max-[359px]:leading-[1.05]":""} ${x.key===active?.key&&x.key!==tier.key?"ring-1 ring-brand ring-inset":""}`}
            disabled={pending || !!basketTier} data-current={x.key===active?.key} onClick={() => { setManualTier(x.key===active?.key?null:x.key); setTender(null); setDone(null); }}><span>{hasLate16&&(x.key==="late"||x.key==="late16")?"Late Access":x.label}{hasLate16&&<><br/><small className="max-[359px]:text-[11px]">{x.from}</small></>}</span></button>)}
        </div>
        <ul className="grid grid-cols-3 gap-1.5" data-testid="rechner-ticket-grid">
          {tier.items.map((i) => <li key={i.key} className={`min-w-0 overflow-hidden rounded-xl border-2 bg-night-2 ${counts[i.key] ? "border-brand-ink" : "border-line"}`}>
            <button type="button" disabled={pending||!cashAllowed} onClick={() => add(i.key, 1)}
              className="flex min-h-14 sm:min-h-[68px] w-full flex-col items-center justify-center gap-0.5 px-1 py-1 text-center text-cream hover:bg-brand/15 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-brand-ink">
              <span className="w-full break-words text-xs font-extrabold leading-tight">{i.label}</span>
              <small className="text-[11px] leading-tight text-cream/75">{i.age}</small>
              <span className="flex items-center justify-center gap-1"><strong className="text-sm tabular-nums">{euro(i.cents, locale)}</strong><span aria-hidden className="rounded bg-brand px-1 font-black text-on-brand">+</span></span>
            </button>
            <div className="flex items-center justify-between gap-1 border-t border-line">
              <button type="button" className="min-h-11 min-w-11 rounded-bl-lg text-xl font-black hover:bg-tint/10 disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-brand-ink" aria-label={t("less", { name: i.label })}
                disabled={pending || !counts[i.key]} onClick={() => add(i.key, -1)}>−</button>
              <span className="min-w-0 flex-1 pr-1 text-center text-xl font-black tabular-nums" data-testid={`rechner-count-${i.key}`}>{counts[i.key] ?? 0}</span>
            </div>
          </li>)}
        </ul>
      </div>

      {/* Payment is always in the same spot. It never jumps down when tickets are added. */}
      <div className="min-w-0 space-y-1 rounded-xl border border-line bg-night px-2 py-1.5" data-testid="rechner-payment">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="min-w-0">
            <p className="text-xs font-bold leading-tight">{t("total")} · {t("persons", { persons })}</p>
            <strong className="text-3xl font-black leading-tight tabular-nums" data-testid="rechner-total">{euro(total, locale)}</strong>
          </div>
          <button type="button" className="btn-ghost min-h-11 px-2 py-1 text-sm" disabled={pending || (!persons && tender === null && ctx === null && manualTier === null)} onClick={reset}>{t("reset")}</button>
        </div>

        <div className="space-y-1" role="group" aria-label={t("given")}>
          <div className="grid grid-cols-3 gap-1 sm:grid-cols-6 md:grid-cols-3">
            <button type="button" aria-pressed={tender?.kind === "exact" && given === total} className={`${tender?.kind === "exact" && given === total ? "btn-primary" : "btn-ghost"} min-h-11 px-1 py-1 text-sm`} disabled={pending || !persons} onClick={() => setTender({kind:"exact",cents:total})}>{t("exact")}</button>
            {GIVEN.map((c) => <button type="button" key={c} aria-pressed={tender?.kind === "preset" && given === c} className={`${tender?.kind === "preset" && given === c ? "btn-primary" : "btn-ghost"} min-h-11 px-1 py-1 text-sm`} disabled={pending || !persons}
              onClick={() => setTender({kind:"preset",cents:c})}>{euro(c, locale)}</button>)}
          </div>
          <div className="grid grid-cols-2 items-stretch gap-1.5">
            <label className="min-w-0 text-[11px] font-bold leading-tight">{t("givenOther")}
              <input type="text" inputMode="decimal" disabled={pending || !persons} maxLength={8} className="input mt-0.5 min-h-11 min-w-0 px-2 py-1" value={tender?.kind==="custom" ? tender.raw : ""}
                aria-invalid={tender?.kind==="custom" && tender.raw!=="" && given===null} onChange={(e) => setTender({kind:"custom",raw:e.target.value})} />
            </label>
            <div className={`flex min-w-0 items-center rounded-lg border px-1.5 py-1 ${change === null ? "border-line text-cream/75" : change>=0?"border-ok bg-ok/15":"border-danger bg-danger/10"}`}>
              {change===null?<p className="text-[11px] leading-tight" data-testid="rechner-need-given">{t(tender?.kind==="custom"&&tender.raw!==""?"invalidGiven":"needGiven")}</p>:
                <p className="break-words text-sm font-black leading-tight sm:text-base" role="status" data-testid="rechner-change">{t(change>=0?"change":"missing", { amount: euro(Math.abs(change), locale) })}</p>}
            </div>
          </div>
        </div>
        <button type="button" className="btn-primary min-h-11 w-full px-2 py-1 text-base leading-tight" disabled={!enough || pending || !cashAllowed || (customer > 0 && (!connected || staleNumber))}
          onClick={() => customer > 0 ? paid(customer) : paidDirect()} data-testid="rechner-pay">{customer > 0 ? t("paidNumber", { number: deskNumber(customer) }) : t("nextCustomer")}</button>

      </div>
    </div>
    <p className="text-xs text-cream/75">{t("hint")}</p>
  </section>;
}
