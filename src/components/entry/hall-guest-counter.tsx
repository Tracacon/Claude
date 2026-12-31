"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { redeemHallGuest, stepHallGuest } from "@/lib/actions/hall-guest";
import { DAS_K_EVENT, placesForEvent, emergencyPlacesForEvent, isSelectableHallPlace, hallPlaceRule, type HallPlace, type HallGuestState } from "@/lib/hall-guest";

type Operation = { place:HallPlace;delta:-1|1|5;op:string };
const coords:Record<HallPlace,[number,number]>={entrance:[11,58],exit:[40,62],"hall-a":[93,22],"hall-b":[88,63],"restaurant-side":[48,80],restaurant:[60,94],chillout:[73,91]};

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
    {emergencyPlacesForEvent(event).length>0&&<details className="rounded-xl border border-line p-3"><summary className="cursor-pointer font-bold">{t("emergencyOnly")}</summary><p className="py-2 text-sm text-cream/75">{t("emergencyRule")}</p><div className="grid gap-2 sm:grid-cols-2">{emergencyPlacesForEvent(event).map(p=><button type="button" key={p} onClick={()=>choose(p)} className="btn-ghost min-h-12 text-left">{t(`places.${p}`)}</button>)}</div></details>}
  </section>;
}

export function HallGuestCounter({event}:{event:string}) {
  const t=useTranslations("HallGuest");
  const locale=useLocale();
  const [state,setState]=useState<HallGuestState|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [pending,setPending]=useState<Operation|null>(null);
  const [busy,setBusy]=useState(false);
  const [code,setCode]=useState("");
  const [choosing,setChoosing]=useState(false);
  const codeRef=useRef("");
  const busyRef=useRef(false);
  const revision=useRef(0);
  const key=`tc-hall-pending:${event}`;
  function stale(e:string) { setError(e); if(e==="expired") setState(null); }
  const load=useCallback(async()=>{
    if(busyRef.current)return;
    const rev=revision.current;
    const r=await stepHallGuest({event,action:"status"}).catch(()=>({error:"unavailable"}));
    if(rev!==revision.current||busyRef.current)return;
    if("error" in r) {setError(r.error);if(r.error==="expired")setState(null);}
    else if(!("closed" in r)){setState(r);setError("");}
    setLoading(false);
  },[event]);
  useEffect(()=>{
    const timer=setTimeout(async()=>{
      const fragment=new URLSearchParams(location.hash.slice(1));
      const c=fragment.get("invite");
      if(c && /^[a-f0-9]{64}$/.test(c)){
        // Never send the raw invite to web-server URLs, referrers or page analytics.
        history.replaceState(null,"",location.pathname+location.search);
        setCode(c);codeRef.current=c;
        busyRef.current=true;
        const r=await redeemHallGuest({event,code:c}).catch(()=>({error:"unavailable"}));
        busyRef.current=false;
        if("error" in r){setError(r.error);if(r.error==="expired"){setCode("");codeRef.current="";}}
        else {setState(r);setCode("");codeRef.current="";try{localStorage.removeItem(key);}catch{/* storage disabled */}}
        setLoading(false);
      }else {
        try{const p=JSON.parse(localStorage.getItem(key)??"null");if(p && typeof p.op==="string")setPending(p);}catch{/* invalid local copy */}
        await load();
      }
    },0);
    const poll=setInterval(()=>{if(!document.hidden && !busyRef.current && !codeRef.current)void load();},10000);
    return()=>{clearTimeout(timer);clearInterval(poll);};
  },[event,key,load]);
  async function act(action:"choose"|"tick"|"leave",place:HallPlace|null,operation?:Operation){
    if(busyRef.current)return;
    busyRef.current=true;revision.current++;setBusy(true);setError("");
    if(operation){setPending(operation);try{localStorage.setItem(key,JSON.stringify(operation));}catch{/* storage disabled */}}
    const r=await stepHallGuest({event,action,place,delta:operation?.delta??null,op:operation?.op??null}).catch(()=>({error:"unavailable"}));
    if("error" in r)stale(r.error);
    else if("closed" in r){setState(null);setError("closed");}
    else {setState(r);setChoosing(false);}
    // Keep an ambiguous network failure until the same operation has been acknowledged.
    if(operation && !("error" in r && r.error==="unavailable")){setPending(null);try{localStorage.removeItem(key);}catch{/* storage disabled */}}
    busyRef.current=false;setBusy(false);
  }
  async function retryInvite(){
    if(!code||busyRef.current)return;
    busyRef.current=true;revision.current++;setBusy(true);
    const r=await redeemHallGuest({event,code}).catch(()=>({error:"unavailable"}));
    if("error" in r){stale(r.error);if(r.error==="expired"){setCode("");codeRef.current="";}}
    else {setState(r);setCode("");codeRef.current="";setError("");try{localStorage.removeItem(key);}catch{/* storage disabled */}setPending(null);}
    busyRef.current=false;setBusy(false);
  }
  function tick(delta:-1|1|5){
    if(!state?.place||pending||busyRef.current)return;
    navigator.vibrate?.(15);
    void act("tick",state.place,{place:state.place,delta,op:crypto.randomUUID()});
  }
  const errorText=error?t.has(`errors.${error}`)?t(`errors.${error}`):t("errors.unavailable"):"";
  return <div className="mx-auto max-w-lg space-y-3" data-testid="hall-guest">
    <header className="card space-y-1"><p className="label">{t("security")}</p><h1 className="text-2xl font-black">{t("title")}</h1>{state&&<span className={`inline-flex rounded-full px-3 py-1 text-xs font-bold ${state.rehearsal?"bg-sun/25":"bg-brand/15"}`}>{t(state.rehearsal?"practice":"live")}</span>}</header>
    {loading&&!state&&<p role="status">{t("loading")}</p>}
    {errorText&&<div role="alert" className="rounded-xl border-2 border-danger bg-danger/10 p-3 font-bold">{errorText}</div>}
    {!state&&!loading&&<section className="card space-y-3"><p>{t("inviteRequired")}</p>{code&&<button type="button" className="btn-primary w-full" disabled={busy} onClick={()=>void retryInvite()}>{t("retry")}</button>}</section>}
    {state&&(!state.place||choosing||!isSelectableHallPlace(event,state.place))&&!pending&&<PlacePicker event={event} choose={p=>{if(!busy)void act("choose",p);}}/>}
    {state?.place&&isSelectableHallPlace(event,state.place)&&!choosing&&<section className="card space-y-3" data-testid="hall-guest-station">
      <div className="flex items-center justify-between gap-2"><h2 className="text-xl font-black">{t(`places.${state.place}`)}</h2><button className="btn-ghost min-h-11 text-sm" disabled={busy||!!pending} onClick={()=>setChoosing(true)}>{t("change")}</button></div>
      <p className="text-sm font-bold">{t(hallPlaceRule(state.place))}</p>
      <p className="text-center text-5xl font-black tabular-nums" data-testid="hall-guest-count">{state.count}</p>
      <button type="button" disabled={busy||!!pending} className={`${state.place==="entrance"?"btn-primary":"btn-danger"} min-h-40 w-full text-7xl font-black`} onClick={()=>tick(1)} aria-label={t("one")}>+1</button>
      <div className="grid grid-cols-2 gap-2"><button type="button" disabled={busy||!!pending} className="btn-ghost min-h-14 text-2xl font-black" onClick={()=>tick(5)} aria-label={t("five")}>+5</button><button type="button" disabled={busy||!!pending||state.count<1} className="btn-ghost min-h-14" onClick={()=>tick(-1)}>{t("undo")}</button></div>
      <p className="text-sm text-cream/75">{t("ends",{time:new Date(state.expires).toLocaleTimeString(locale,{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Berlin"})})}</p>
    </section>}
    {pending&&state&&<section className="card space-y-2 border-2 border-sun"><p className="font-bold">{t("pending")}</p><button disabled={busy} className="btn-primary w-full" onClick={()=>void act("tick",pending.place,pending)}>{t("retry")}</button></section>}
    {state&&<button className="btn-ghost min-h-12 w-full" disabled={busy||!!pending} onClick={()=>void act("leave",null)}>{t("finish")}</button>}
  </div>;
}
