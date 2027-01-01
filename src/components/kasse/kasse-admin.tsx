"use client";
import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { kassePrices, kasseReport, kasseSavePrices, kasseSetControl, kasseVoid } from "@/lib/actions/kasse";
import { euro, kasseSuggestedPrices, parseEuro, parsePriceDraft, priceDraftKey, type KasseReport, type KasseTier } from "@/lib/kasse";

export function KasseAdmin({ event, rehearsal, controlEnabled, afterChange }: { event:string; rehearsal:boolean; controlEnabled:boolean; afterChange:()=>Promise<unknown> }) {
  const t=useTranslations("Kasse");
  const locale=useLocale();
  const [tiers,setTiers]=useState<KasseTier[]|null>(null);
  const [rawPrices,setRawPrices]=useState<Record<string,string>>({});
  const parsedTiers=tiers?parsePriceDraft(tiers,rawPrices):null;
  const [report,setReport]=useState<KasseReport|null>(null);
  const [voidNumber,setVoidNumber]=useState<number|null>(null);
  const [reason,setReason]=useState("");
  const [ok,setOk]=useState("");
  const [consent,setConsent]=useState(false);
  const [pending,start]=useTransition();
  function run(action:()=>Promise<boolean>, refresh=true) {
    setOk("");
    start(async()=>{
      try { const success=await action(); setOk(success ? t("saved") : t("errors.unavailable")); if(success && refresh) await afterChange(); }
      catch { setOk(t("errors.unavailable")); }
    });
  }
  function change(path:number,value:Partial<KasseTier>) {
    setTiers(s=>s?.map((row,i)=>i===path?{...row,...value}:row)??null);
  }
  return <section className="card space-y-3">
    <h2 className="text-xl font-bold">{t("admin")}</h2>
    <div className="flex flex-wrap gap-2">
      <button className="btn-ghost min-h-11" disabled={pending} onClick={()=>run(async()=>{ const x=await kassePrices({event}); if("error" in x)return false;setTiers(kasseSuggestedPrices(event,x.tiers));setRawPrices({});return true;},false)}>{t("editPrices")}</button>
      <button className="btn-ghost min-h-11" disabled={pending} onClick={()=>run(async()=>{ const x=await kasseReport({event,rehearsal});if("error" in x)return false;setReport(x);return true;},false)}>{t("report")}</button>
    </div>
    {tiers && <div className="space-y-3">
      {tiers.map((tier,k)=><fieldset key={tier.key} className="rounded-xl border border-cream/25 p-3">
        <legend className="font-semibold">{tier.label}</legend>
        <label className="label">{t("validFrom")}<input type="time" className="input" value={tier.from} onChange={e=>change(k,{from:e.target.value})}/></label>
        {tier.items.map(item=>{const key=priceDraftKey(tier.key,item.key),raw=rawPrices[key]??String(item.cents/100),cents=parseEuro(raw);return <label className="label" key={item.key}>{item.label} · {item.age}
          <input type="text" inputMode="decimal" maxLength={8} className="input" value={raw} aria-invalid={cents===null||cents>100000}
            onChange={e=>setRawPrices(prev=>({...prev,[key]:e.target.value}))}/>
        </label>})}
      </fieldset>)}
      {!parsedTiers&&<p role="alert" className="text-sm font-bold text-danger">{t("errors.invalid")}</p>}
      <button className="btn-primary min-h-11" disabled={pending||!parsedTiers} onClick={()=>{if(parsedTiers)run(async()=>!("error" in await kasseSavePrices({event,tiers:parsedTiers,confirm:true})))}}>{t("confirmPrices")}</button>
    </div>}
    {!rehearsal && <div className="space-y-2">
      {!controlEnabled && <label className="flex gap-2"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>{t("controlConsent")}</label>}
      <button className="btn-ghost min-h-11" disabled={pending || !controlEnabled && !consent} onClick={()=>run(async()=>!("error" in await kasseSetControl({event,enable:!controlEnabled})))}>{t(controlEnabled?"disableControl":"enableControl")}</button>
    </div>}
    {report && <div className="space-y-2">
      <p className="font-bold">{t("reportTotals",{sold:report.persons,admitted:report.admittedPersons,total:euro(report.totalCents,locale)})}</p>
      <ul>{report.byMethod.map(row=><li key={row.method}>{t(row.method==="bar"?"methods.bar":"methods.karte")}: {euro(row.totalCents,locale)}</li>)}</ul>
      <ul>{report.byTier.map(row=><li key={row.tier}>{row.tier}: {euro(row.totalCents,locale)} · {row.sales}</li>)}</ul>
      <ul>{report.byCashier.map(row=><li key={row.cashier}>{row.cashier}: {euro(row.totalCents,locale)} · {row.sales}</li>)}</ul>
      <label className="label">{t("receiptNo")}<input type="number" min={1} className="input" value={voidNumber??""} onChange={e=>setVoidNumber(Number(e.target.value)||null)}/></label>
      <label className="label">{t("voidReason")}<input className="input" value={reason} maxLength={200} onChange={e=>setReason(e.target.value)}/></label>
      <button className="btn-ghost min-h-11 border-danger" disabled={pending||!voidNumber||reason.trim().length<3} onClick={()=>run(async()=>{
        if(!voidNumber)return false;
        const x=await kasseVoid({event,rehearsal,number:voidNumber,reason});if("error" in x)return false;
        setVoidNumber(null);setReason("");const next=await kasseReport({event,rehearsal});if(!("error" in next))setReport(next);return true;
      })}>{t("void")}</button>
      <ul>{report.voided.map(row=><li className="font-semibold text-danger" key={row.number}>#{row.number} · {euro(row.totalCents,locale)} · {row.reason} · {row.by} · {new Date(row.at).toLocaleString(locale,{timeZone:"Europe/Berlin"})}</li>)}</ul>
    </div>}
    {ok && <p role="status">{ok}</p>}
  </section>;
}
