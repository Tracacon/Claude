"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { redeemHallGuest, stepHallGuest, tickHallGuestMany } from "@/lib/actions/hall-guest";
import { DAS_K_EVENT, placesForEvent, isSelectableHallPlace, hallPlaceRule, type HallPlace, type HallGuestState } from "@/lib/hall-guest";

import {useHallTicks} from "./use-hall-ticks";
import {saveHallTick,type HallDelta,type HallTick} from "@/lib/hall-ticks";
const scopeFor=(event:string,state:HallGuestState)=>state.place?`guest:${event}:${state.rehearsal?"probe":"live"}:${state.id}:${state.place}`:null;

const coords:Record<HallPlace,[number,number]>={entrance:[11,58],exit:[40,62],"hall-a":[93,22],"hall-b":[88,63],"restaurant-side":[47,82],restaurant:[60,97],chillout:[73,94]};

function PlacePicker({event,choose}:{event:string;choose:(p:HallPlace)=>void}) {
  const t=useTranslations("HallGuest");
  const places=placesForEvent(event);
  return <section className="card space-y-3">
    <h2 className="text-xl font-black">{t("choose")}</h2>
    {event===DAS_K_EVENT && <div className="relative aspect-[1.4] rounded-xl border border-line bg-night-2" aria-label={t("map")}>
      {/* Public wayfinding schematic only. No private security deployment plan or post assignments. */}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden="true">
        <path d="M5 23H32V18H91V9H97V70H72V54H49V72H34V57H17V70H5Z" fill="#5ce5e9" fillOpacity=".11" stroke="#5ce5e9" strokeWidth=".45"/>
        <rect x="45" y="52" width="9" height="27" rx="1" fill="#5ce5e9" opacity=".22"/>
        <rect x="49" y="82" width="23" height="15" rx="1" fill="#f6c430" opacity=".22"/>
        <rect x="74" y="74" width="13" height="19" rx="1" fill="#f6c430" opacity=".16"/>
      </svg>
      <span className="absolute left-[34%] top-[27%] text-[10px] font-bold text-cream/70">{t("hall")}</span>
      <span className="absolute left-[44%] top-[65%] text-[10px] font-bold text-cream/70">{t("trade")}</span>
      <span className="absolute left-[55%] top-[84%] text-[10px] font-bold text-cream/70">{t("restaurantZone")}</span>
      <span className="absolute left-[77%] top-[78%] text-[10px] font-bold text-cream/70">{t("chill")}</span>
      {places.map((p,i)=><button key={p} type="button" className={`absolute flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 font-black shadow-md ${p==="entrance"?"border-night bg-brand text-night":"border-cream bg-danger text-white"}`} style={{left:`${coords[p][0]}%`,top:`${coords[p][1]}%`}} onClick={()=>choose(p)} aria-label={t(`places.${p}`)}>{i+1}</button>)}
    </div>}
    <div className="grid gap-2 sm:grid-cols-2">{places.map((p,i)=><button type="button" key={p} onClick={()=>choose(p)} className="btn-ghost min-h-12 text-left"><span className="mr-2 font-black text-brand">{i+1}.</span>{t(`places.${p}`)}</button>)}</div>
    <p className="text-sm text-cream/75">{t("emergencyRule")}</p>
  </section>;
}

export function HallGuestCounter({event}:{event:string}) {
  const t=useTranslations("HallGuest");
  const locale=useLocale();
  const [state,setState]=useState<HallGuestState|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const localPending=useRef(false);
  const allowLegacy=useRef(true);
  const [legacyWarning,setLegacyWarning]=useState(false);
  const [busy,setBusy]=useState(false);
  const [code,setCode]=useState("");
  const [choosing,setChoosing]=useState(false);
  const codeRef=useRef("");
  const busyRef=useRef(false);
  const revision=useRef(0);
  const key=`tc-hall-pending:${event}`;
  const orphanKey=`tc-hall-unresolved-legacy:${event}`;
  const guestId=state?.id,guestPlace=state?.place;
  const sendBatch=useCallback(async(ops:HallTick[])=>{
    if(!guestId||!guestPlace)return {error:"invalid"};
    revision.current++;
    const r=await tickHallGuestMany({event,guest:guestId,place:guestPlace,ops}).catch(()=>({error:"unavailable"}));
    if("error" in r){setError(r.error);return r;}
    setState(r);setError("");
  },[event,guestId,guestPlace]);
  const scope=state?scopeFor(event,state):null;
  const ticks=useHallTicks(scope,sendBatch,localPending);
  // Preserve any pending tap made by the immediately preceding version, on the same
  // signed guest session only. A newly redeemed guest must never inherit someone else's count.
  const migrateLegacy=useCallback((r:HallGuestState)=>{
    try{
      if(localStorage.getItem(orphanKey)){setLegacyWarning(true);return;}
      const raw=localStorage.getItem(key);if(!raw)return;
      if(!allowLegacy.current){localStorage.setItem(orphanKey,raw);localStorage.removeItem(key);setLegacyWarning(true);return;}
      const p=JSON.parse(raw);
      const oldScope=scopeFor(event,r);
      if(!oldScope||p.place!==r.place){setLegacyWarning(true);return;}
      saveHallTick(localStorage,oldScope,{op:p.op,delta:p.delta,order:Date.now()*1000});
      localStorage.removeItem(key);
      setLegacyWarning(false);
    }catch{setLegacyWarning(true);}
  },[event,key,orphanKey]);
  function stale(e:string) { setError(e); if(e==="expired") setState(null); }
  const load=useCallback(async()=>{
    if(busyRef.current||localPending.current)return;
    const rev=revision.current;
    const r=await stepHallGuest({event,action:"status"}).catch(()=>({error:"unavailable"}));
    if(rev!==revision.current||busyRef.current||localPending.current)return;
    if("error" in r) {setError(r.error);if(r.error==="expired")setState(null);}
    else if(!("closed" in r)){migrateLegacy(r);setState(r);setError("");}
    setLoading(false);
  },[event,migrateLegacy]);
  useEffect(()=>{
    const timer=setTimeout(async()=>{
      const fragment=new URLSearchParams(location.hash.slice(1));
      const c=fragment.get("invite");
      if(c && /^[a-f0-9]{64}$/.test(c)){
        // Never send the raw invite to web-server URLs, referrers or page analytics.
        history.replaceState(null,"",location.pathname+location.search);
        allowLegacy.current=false;setCode(c);codeRef.current=c;
        busyRef.current=true;
        const r=await redeemHallGuest({event,code:c}).catch(()=>({error:"unavailable"}));
        busyRef.current=false;
        if("error" in r){setError(r.error);if(r.error==="expired"){setCode("");codeRef.current="";}}
        else {migrateLegacy(r);setState(r);setCode("");codeRef.current="";}
        setLoading(false);
      }else {
        await load();
      }
    },0);
    const poll=setInterval(()=>{if(!document.hidden && !busyRef.current && !localPending.current && !codeRef.current)void load();},20000);
    return()=>{clearTimeout(timer);clearInterval(poll);};
  },[event,load,migrateLegacy]);
  async function act(action:"choose"|"leave",place:HallPlace|null){
    if(busyRef.current||localPending.current||legacyWarning)return;
    busyRef.current=true;revision.current++;setBusy(true);setError("");
    const r=await stepHallGuest({event,action,place}).catch(()=>({error:"unavailable"}));
    if("error" in r)stale(r.error);
    else if("closed" in r){setState(null);setError("closed");}
    else {setState(r);setChoosing(false);}
    busyRef.current=false;setBusy(false);
  }
  async function retryInvite(){
    if(!code||busyRef.current)return;
    busyRef.current=true;revision.current++;setBusy(true);
    const r=await redeemHallGuest({event,code}).catch(()=>({error:"unavailable"}));
    if("error" in r){stale(r.error);if(r.error==="expired"){setCode("");codeRef.current="";}}
    else {migrateLegacy(r);setState(r);setCode("");codeRef.current="";setError("");}
    busyRef.current=false;setBusy(false);
  }
  function tick(delta:HallDelta){
    if(!state?.place||!isSelectableHallPlace(event,state.place)||busyRef.current||!ticks.ready||legacyWarning)return;
    if(ticks.enqueue(delta,state.count))navigator.vibrate?.(15);
  }
  const errorText=error&&!(ticks.count&&error==="unavailable")?t.has(`errors.${error}`)?t(`errors.${error}`):t("errors.unavailable"):"";
  return <div className="mx-auto max-w-lg space-y-3" data-testid="hall-guest">
    <header className="card space-y-1"><p className="label">{t("security")}</p><h1 className="text-2xl font-black">{t("title")}</h1>{state&&<span className={`inline-flex rounded-full px-3 py-1 text-xs font-bold ${state.rehearsal?"bg-sun/25":"bg-brand/15"}`}>{t(state.rehearsal?"practice":"live")}</span>}</header>
    {loading&&!state&&<p role="status">{t("loading")}</p>}
    {errorText&&<div role="alert" className="rounded-xl border-2 border-danger bg-danger/10 p-3 font-bold">{errorText}</div>}
    {!state&&!loading&&<section className="card space-y-3"><p>{t("inviteRequired")}</p>{code&&<button type="button" className="btn-primary w-full" disabled={busy} onClick={()=>void retryInvite()}>{t("retry")}</button>}</section>}
    {state&&(!state.place||choosing||!isSelectableHallPlace(event,state.place))&&!ticks.count&&!legacyWarning&&<PlacePicker event={event} choose={p=>{if(!busy)void act("choose",p);}}/>}
    {state?.place&&isSelectableHallPlace(event,state.place)&&!choosing&&<section className="card space-y-3" data-testid="hall-guest-station">
      <div className="flex items-center justify-between gap-2"><h2 className="text-xl font-black">{t(`places.${state.place}`)}</h2><button className="btn-ghost min-h-11 text-sm" disabled={busy||!!ticks.count||legacyWarning} onClick={()=>setChoosing(true)}>{t("change")}</button></div>
      <p className="text-sm font-bold">{t(hallPlaceRule(state.place))}</p>
      <p className="text-center text-5xl font-black tabular-nums" data-testid="hall-guest-count">{state.count+ticks.shown}</p>
      <p className="-mt-2 text-center text-sm text-cream/75" data-testid="hall-guest-saving" data-saved={!ticks.count}>{ticks.count?t("saving"):t("saved")}</p>
      <button type="button" disabled={busy||!ticks.ready||legacyWarning} className={`${state.place==="entrance"?"btn-primary":"btn-danger"} min-h-40 w-full touch-manipulation select-none text-7xl font-black`} onClick={()=>tick(1)} aria-label={t("one")}>+1</button>
      <div className="grid grid-cols-2 gap-2"><button type="button" disabled={busy||!ticks.ready||legacyWarning} className="btn-ghost min-h-14 touch-manipulation select-none text-2xl font-black" onClick={()=>tick(5)} aria-label={t("five")}>+5</button><button type="button" disabled={busy||!ticks.ready||legacyWarning||ticks.restored||state.count+ticks.delta<1} className="btn-ghost min-h-14 touch-manipulation select-none" onClick={()=>tick(-1)}>{t("undo")}</button></div>
      <p className="text-sm text-cream/75">{t("ends",{time:new Date(state.expires).toLocaleTimeString(locale,{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Berlin"})})}</p>
    </section>}
    {ticks.late&&state&&<section role="status" className="card space-y-2 border-2 border-sun" data-testid="hall-guest-pending">
      <p className="font-bold">{t("batchPending",{count:ticks.count,delta:ticks.delta})}</p><p>{t(ticks.restored?"batchRestoredHint":ticks.error?"batchRetryHint":"batchWaitHint")}</p>
      {ticks.error&&<button className="btn-primary w-full" onClick={ticks.retry}>{t("retry")}</button>}
    </section>}
    {(ticks.storageWarning||legacyWarning)&&<p role="alert" className="error">{t("batchStorage")}</p>}
    {state&&<button className="btn-ghost min-h-12 w-full" disabled={busy||!!ticks.count||legacyWarning} onClick={()=>void act("leave",null)}>{t("finish")}</button>}
  </div>;
}
