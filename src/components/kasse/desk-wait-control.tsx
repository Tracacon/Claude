"use client";
/* eslint-disable @next/next/no-img-element -- QR code generated locally */
import { useState, useTransition, useRef, useEffect, useCallback } from "react";
import { useLocale, useTranslations } from "next-intl";
import QRCode from "qrcode";
import { deskWaitConfigure, deskWaitIssue, deskWaitWarn, deskWaitSummary } from "@/lib/actions/desk-wait";
import { deskGuestPath, newDeskCode, type DeskWaitSummary } from "@/lib/desk-wait";
export function DeskWaitControl({event,rehearsal,enabled,admin,afterChange,onEnabledChange}:{event:string;rehearsal:boolean;enabled:boolean;admin:boolean;afterChange?:()=>void;onEnabledChange:(enabled:boolean)=>void}){
 const t=useTranslations('DeskWait');const locale=useLocale();const [persons,setPersons]=useState(1);const [pending,start]=useTransition();const [message,setMessage]=useState('');const [issued,setIssued]=useState<{number:number;code:string;qr:string}|null>(null);
 const [summary,setSummary]=useState<DeskWaitSummary|null>(null);
 const refresh=useCallback(async()=>{try{const r=await deskWaitSummary({event,rehearsal});setSummary('error'in r?null:r);}catch{setSummary(null)}},[event,rehearsal]);
 useEffect(()=>{if(!enabled)return;const s=setTimeout(()=>void refresh(),0);const p=setInterval(()=>{if(!document.hidden)void refresh()},5000);return()=>{clearTimeout(s);clearInterval(p)}},[enabled,refresh]);
 const key=`tc.desk.issue.${event}.${rehearsal}`;
 const retry=useRef<{request:string;code:string;persons:number}|null>(null);
 function issue(){start(async()=>{try{
  if(!retry.current){try{retry.current=JSON.parse(sessionStorage.getItem(key)??'null');}catch{} }
  retry.current??={request:crypto.randomUUID(),code:newDeskCode(),persons};const p=retry.current;
  try{sessionStorage.setItem(key,JSON.stringify(p));}catch{}
  const r=await deskWaitIssue({event,rehearsal,...p});if('error'in r){setMessage(t('issueError'));if(r.error!=='unavailable'){retry.current=null;try{sessionStorage.removeItem(key)}catch{}}return;}
  const url=`${window.location.origin}/${locale}${deskGuestPath(event,rehearsal)}#warte=${p.code}`;
  setIssued({number:r.number,code:p.code,qr:await QRCode.toDataURL(url,{width:400,margin:4})});setMessage('');retry.current=null;try{sessionStorage.removeItem(key)}catch{};afterChange?.();void refresh();
 }catch{setMessage(t('issueError'))}})}
 function warn(){start(async()=>{try{const r=await deskWaitWarn({event,rehearsal});setMessage('error'in r?t('warnError'):t('warnOk',{number:r.number}));afterChange?.();void refresh();}catch{setMessage(t('warnError'))}})}
 function toggle(){if(enabled&&!window.confirm(t('disableConfirm')))return;start(async()=>{try{const r=await deskWaitConfigure(event,!enabled);if('error'in r){setMessage(t('issueError'));return;}onEnabledChange(!enabled);setMessage(t('reloadMonitor'));setIssued(null);}catch{setMessage(t('issueError'))}})}
 return <section className="card space-y-3" data-testid="desk-wait-control"><h2 className="font-extrabold">{t('controlTitle')}</h2>
 {!rehearsal&&admin&&<button type="button" className={enabled?'btn-ghost':'btn-primary'} disabled={pending} onClick={toggle}>{t(enabled?'disable':'enable')}</button>}
 {enabled&&<><p className="text-sm">{t('controlHint')}</p><label className="block text-sm">{t('persons')} <input className="input max-w-24 ml-2" type="number" min="1" max="50" value={persons} onChange={e=>setPersons(Math.max(1,Math.min(50,Math.trunc(Number(e.target.value)||1))))}/></label>
 <div className="flex flex-wrap gap-2"><button className="btn-primary min-h-11" type="button" disabled={pending||!!issued} onClick={issue}>{t('issue')}</button><button className="btn-ghost min-h-11" type="button" disabled={pending} onClick={warn}>{t('warn')}</button></div>
 {summary&&<div className="rounded-lg border border-line p-2 text-sm" data-testid="desk-wait-summary"><p className="font-bold">{t('summary',{groups:summary.groups,persons:summary.persons})}</p><ul>{summary.next.map(n=><li key={n.number}>K {n.number} · {t('groupSize',{count:n.persons})}{n.called?` · ${t('shortCalled')}`:n.warned?` · ${t('shortSoon')}`:''}</li>)}</ul></div>}
 {issued&&<div className="rounded-xl border-2 border-brand p-3 text-center" data-testid="private-desk-qr"><p className="text-xl font-black">K {issued.number}</p><p className="text-sm">{t('privateHint')}</p><img className="mx-auto w-56 max-w-full rounded-lg bg-white" src={issued.qr} alt={t('privateQr')}/><code className="block break-all select-all text-sm">{issued.code.match(/.{1,4}/g)?.join(' ')}</code><button className="btn-ghost mt-2" onClick={()=>setIssued(null)}>{t('closeCode')}</button></div>}
 </>}
 {message&&<p role="status" className="text-sm font-bold">{message}</p>}</section>
}
