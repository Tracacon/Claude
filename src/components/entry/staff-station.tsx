"use client";
/* eslint-disable @next/next/no-img-element -- private one-time QR, existing monitor exchange */
import {useCallback,useEffect,useRef,useState,useTransition} from "react";
import {useTranslations} from "next-intl";
import {readStaffStation} from "@/lib/team-state-client";
import {staffDeskIssue} from "@/lib/actions/staff-station";
import {staffHint,type StaffStationStatus} from "@/lib/staff-station";
import {newDeskCode,validDeskCode} from "@/lib/desk-wait";
import {useDeskDisplay} from "./use-desk-display";

export function StaffStation({event,rehearsal,lane}:{event:string;rehearsal:boolean;lane:"desk"|"entry"}){
 const t=useTranslations("StaffStation");
 const [status,setStatus]=useState<StaffStationStatus|null>(null);
 const [missing,setMissing]=useState(false);
 const serial=useRef(0);
 const invalidate=useCallback(()=>{serial.current++},[]);
 const refresh=useCallback(async()=>{
  const seq=++serial.current;
  const r=await readStaffStation({event,rehearsal}).catch(()=>({error:"unavailable"}));
  if(seq!==serial.current)return;
  if("error"in r){setStatus(null);setMissing(r.error==="missing");}else{setStatus(r);setMissing(false);}
 },[event,rehearsal]);
 useEffect(()=>{
  const a=setTimeout(()=>void refresh(),0),b=setInterval(()=>{if(!document.hidden)void refresh()},3500);
  const visible=()=>{if(!document.hidden)void refresh()};document.addEventListener("visibilitychange",visible);
  return()=>{invalidate();clearTimeout(a);clearInterval(b);document.removeEventListener("visibilitychange",visible)};
 },[refresh,invalidate]);
 const mode=staffHint(status,lane);
 const urgent=status?.occupancy==="full"||status?.entryMode==="paused"||status?.entryMode==="closed";
 const approved=lane==="desk"&&mode==="waitlist"||lane==="entry"&&mode==="entryOpen"&&!urgent&&status?.occupancy==="ok";

 // Normal cashier work needs a thin status line, not a second introductory card.
 // Exceptions and the actual waitlist issue controls retain their full explanation.
 if(lane==="desk"&&mode==="cash"&&!missing)return <section className={`panel px-2.5 py-1.5 ${urgent?"border-sun":"border-line"}`} data-testid="staff-station" data-mode={mode}>
  <div role="status" aria-live="polite" className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
   <h2 className="text-base font-black">{t("cash")}</h2>
   {status&&<p className="text-xs font-bold">{t(`occupancy.${status.occupancy}`)}{status.inside!==null&&status.capacity!==null?` · ${status.inside} / ${status.capacity}`:""}</p>}
   {status?.entryMode==="paused"&&<p className="w-full text-xs font-bold">{t("entryPausedDesk")}</p>}
  </div>
 </section>;

 return <section className={`${lane==="desk"?"panel p-2.5 space-y-2":"card space-y-3"} border-2 ${approved?"border-ok":urgent?"border-sun":"border-line"}`} data-testid="staff-station" data-mode={mode}>
  <div role="status" aria-live="polite">
   <p className="text-xs font-bold uppercase tracking-wide">{t("instruction")}</p>
   <h2 className="text-xl font-black">{t(missing?"missing":mode)}</h2>
   <p className="text-sm">{t(missing?"missingHint":`${mode}Hint`)}</p>
   {status&&<p className="mt-2 text-sm font-bold">{t(`occupancy.${status.occupancy}`)}{status.inside!==null&&status.capacity!==null?` · ${status.inside} / ${status.capacity}`:""}</p>}
   {lane==="desk"&&status?.entryMode==="paused"&&<p className="text-sm font-bold">{t("entryPausedDesk")}</p>}
   {lane==="entry"&&(status?.occupancy==="full"||status?.occupancy==="unknown"||status?.occupancy==="warn")&&<p className="text-sm font-bold">{t("askLead")}</p>}
  </div>
  {lane==="desk"&&mode==="waitlist"&&status?.canIssueDesk&&<StaffDeskIssue event={event} rehearsal={rehearsal} afterChange={refresh}/>}
 </section>;
}

type Attempt={request:string;code:string;persons:number};
function StaffDeskIssue({event,rehearsal,afterChange}:{event:string;rehearsal:boolean;afterChange:()=>void}){
 const t=useTranslations("StaffStation");
 const [persons,setPersons]=useState(1),[issued,setIssued]=useState<{number:number;code:string}|null>(null),[error,setError]=useState(""),[retryPersons,setRetryPersons]=useState<number|null>(null),[pending,start]=useTransition();
 const attempt=useRef<Attempt|null>(null);
 const key=`tc.staff.desk.issue.${event}.${rehearsal}`;
 const displayed=useDeskDisplay(event,rehearsal);
 async function issue(){
  setError("");
  // The preceding group must never see its stale QR while a new slot is in flight.
  setIssued(null);
  if(!attempt.current){try{const p=JSON.parse(sessionStorage.getItem(key)??"null");if(p&&typeof p.request==="string"&&validDeskCode(p.code)&&Number.isInteger(p.persons)&&p.persons>=1&&p.persons<=50)attempt.current=p;}catch{}}
  attempt.current??={request:crypto.randomUUID(),code:newDeskCode(),persons};
  const p=attempt.current;try{sessionStorage.setItem(key,JSON.stringify(p));}catch{}
  const r=await staffDeskIssue({event,rehearsal,...p}).catch(()=>({error:"unavailable"} as const));
  if("error"in r){
   setError(r.error==="not_released"||r.error==="locked"||r.error==="disabled"?t("changed"):t("issueFailed"));
   if(r.error!=="unavailable"){attempt.current=null;setRetryPersons(null);try{sessionStorage.removeItem(key)}catch{}}else setRetryPersons(p.persons);
  }else{
   setIssued({number:r.number,code:p.code});attempt.current=null;setRetryPersons(null);try{sessionStorage.removeItem(key)}catch{}
  }
  afterChange();
 }
 return <div className="space-y-2" data-testid="staff-desk-issue">
  <div className="flex flex-wrap items-center justify-between gap-2">
  <p className="text-sm font-bold">{t("persons")}</p>
  <div className="flex items-center gap-1">
   <button type="button" className="btn-ghost min-h-12 min-w-12" aria-label={t("less")} disabled={pending||retryPersons!==null||persons<=1} onClick={()=>setPersons(n=>n-1)}>−</button>
   <output className="min-w-16 text-center text-3xl font-black tabular-nums">{retryPersons??persons}</output>
   <button type="button" className="btn-ghost min-h-12 min-w-12" aria-label={t("more")} disabled={pending||retryPersons!==null||persons>=50} onClick={()=>setPersons(n=>n+1)}>+</button>
  </div>
  </div>
  <button type="button" onClick={()=>start(issue)} disabled={pending} className="btn-primary min-h-14 w-full text-lg font-black" data-testid="staff-issue-button">{retryPersons!==null?t("retry"):t("issue")}</button>
  {issued!==null&&<p className="text-lg font-black" role="status">K {issued.number} · {t("issued")}</p>}
  {!pending&&issued&&displayed&&displayed.number===issued.number&&"code"in displayed&&displayed.code===issued.code&&<div className="rounded-xl border-2 border-brand p-3 text-center" data-testid="staff-private-qr"><p className="text-2xl font-black">K {displayed.number}</p><img className="mx-auto w-44 rounded-lg bg-white" src={displayed.qr} alt={t("qr")}/><p className="text-sm">{t("scan")}</p></div>}
  {error&&<p role="alert" className="error">{error}</p>}
 </div>;
}
