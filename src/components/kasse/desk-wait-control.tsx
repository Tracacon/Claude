"use client";
import { readDeskWaitSummary as deskWaitSummary } from "@/lib/team-state-client";
/* eslint-disable @next/next/no-img-element -- QR code generated locally */
import { useState, useTransition, useEffect, useCallback } from "react";
import { useLocale, useTranslations } from "next-intl";
import QRCode from "qrcode";
import { deskWaitConfigure, deskWaitIssue, deskWaitWarn, deskWaitSetEstimate } from "@/lib/actions/desk-wait";
import { useDeskDisplay } from "@/components/entry/use-desk-display";
import { setRemoteMonitorClient as setRemoteMonitor } from "@/lib/monitor-remote-client";
import { saveMonitorSettings } from "@/lib/monitor-link";
import { publishDeskDisplay } from "@/lib/desk-handoff-display";
import { issueAttempt, type IssueAttempt } from "@/lib/issue-retry";
import { OpenIssue, useOpenIssue } from "@/components/entry/open-issue";
import { deskGuestPath, type DeskWaitSummary } from "@/lib/desk-wait";
export function DeskWaitControl({event,rehearsal,enabled,admin,afterChange,onEnabledChange}:{event:string;rehearsal:boolean;enabled:boolean;admin:boolean;afterChange?:()=>void;onEnabledChange:(enabled:boolean)=>void}){
 const t=useTranslations('DeskWait');const locale=useLocale();const [persons,setPersons]=useState(1);const [pending,start]=useTransition();const [message,setMessage]=useState('');const [issued,setIssued]=useState<{number:number;code:string;qr:string}|null>(null);
 const displayed=useDeskDisplay(event,rehearsal);
 const [summary,setSummary]=useState<DeskWaitSummary|null>(null);
 const [estimateDraft,setEstimateDraft]=useState<string|null>(null);
 const refresh=useCallback(async()=>{try{const r=await deskWaitSummary({event,rehearsal});setSummary('error'in r?null:r);}catch{setSummary(null)}},[event,rehearsal]);
 useEffect(()=>{if(!enabled)return;const s=setTimeout(()=>void refresh(),0);const p=setInterval(()=>{if(!document.hidden)void refresh()},5000);return()=>{clearTimeout(s);clearInterval(p)}},[enabled,refresh]);
 const key=`tc.desk.issue.${event}.${rehearsal}`;
 const {open,setOpen,remember,forget}=useOpenIssue(key);
 function issue(again:IssueAttempt|null){start(async()=>{
  const p=issueAttempt(again,again?.persons??persons);
  try{setMessage('');remember(p);
   const r=await deskWaitIssue({event,rehearsal,request:p.request,code:p.handoff,persons:p.persons});
   if('error'in r){if(r.error==='unavailable'){setOpen(p);return;}forget();setMessage(t(r.error==='missing'?'handoffMigrationMissing':'issueError'));return;}
   const url=`${window.location.origin}/${locale}${deskGuestPath(event,rehearsal)}#uebergabe=${p.handoff}`;
   const qr=await QRCode.toDataURL(url,{width:400,margin:4});setIssued({number:r.number,code:p.handoff,qr});publishDeskDisplay(event,rehearsal,{number:r.number,qr});
   forget(); // erst jetzt: Ohne angezeigten QR-Code bleibt die Ausgabe offen, auch nach dem Neuladen
   afterChange?.();void refresh();
  }catch{setOpen(p)}})}
 function clearDisplay(){const number=displayed?.number;setIssued(null);publishDeskDisplay(event,rehearsal,null);saveMonitorSettings({deskNotice:null});if(number)void setRemoteMonitor({event,rehearsal,lane:"desk",action:"clear",number}).then(r=>{if("error"in r&&r.error!=="missing")setMessage(t("issueError"));});}
 function saveEstimate(minutes:number|null){start(async()=>{try{const r=await deskWaitSetEstimate({event,rehearsal,minutes});if('error'in r){setMessage(t('issueError'));return;}setEstimateDraft(null);setMessage(t('estimateSaved'));void refresh();}catch{setMessage(t('issueError'))}})}
 function warn(){start(async()=>{try{const r=await deskWaitWarn({event,rehearsal});setMessage('error'in r?t('warnError'):t('warnOk',{number:r.number}));afterChange?.();void refresh();}catch{setMessage(t('warnError'))}})}
 function toggle(){if(enabled&&!window.confirm(t('disableConfirm')))return;start(async()=>{try{const r=await deskWaitConfigure(event,!enabled);if('error'in r){setMessage(t('issueError'));return;}onEnabledChange(!enabled);setMessage(t('reloadMonitor'));clearDisplay();}catch{setMessage(t('issueError'))}})}
 return <section className="card space-y-3" data-testid="desk-wait-control"><h2 className="font-extrabold">{t('controlTitle')}</h2>
 {!rehearsal&&admin&&<button type="button" className={enabled?'btn-ghost':'btn-primary'} disabled={pending} onClick={toggle}>{t(enabled?'disable':'enable')}</button>}
 {enabled&&<><p className="text-sm">{t('controlHint')}</p><label className="block text-sm">{t('persons')} <input className="input max-w-24 ml-2" type="number" min="1" max="50" value={persons} onChange={e=>setPersons(Math.max(1,Math.min(50,Math.trunc(Number(e.target.value)||1))))}/></label>
 <div className="flex flex-wrap gap-2"><button className="btn-primary min-h-11" type="button" disabled={pending||open!==null} onClick={()=>issue(null)}>{t('issue')}</button><button className="btn-ghost min-h-11" type="button" disabled={pending} onClick={warn}>{t('warn')}</button></div>
 {open&&<OpenIssue attempt={open} pending={pending} onRetry={()=>issue(open)} onNew={forget}/>}
 <div className="space-y-2"><label className="block text-sm font-bold">{t('estimateLabel')} <input className="input max-w-24 ml-2" type="number" min="1" max="240" value={estimateDraft??summary?.estimatedMinutes??''} onChange={e=>setEstimateDraft(e.target.value)}/></label><div className="flex gap-2"><button className="btn-ghost min-h-11" disabled={pending||!Number.isInteger(Number(estimateDraft??summary?.estimatedMinutes))||Number(estimateDraft??summary?.estimatedMinutes)<1||Number(estimateDraft??summary?.estimatedMinutes)>240} onClick={()=>saveEstimate(Number(estimateDraft??summary?.estimatedMinutes))}>{t('saveEstimate')}</button><button className="btn-ghost min-h-11" disabled={pending} onClick={()=>saveEstimate(null)}>{t('clearEstimate')}</button></div></div>
 {summary&&<div className="rounded-lg border border-line p-2 text-sm" data-testid="desk-wait-summary"><p className="font-bold">{t('summary',{groups:summary.groups,persons:summary.persons})}</p><ul>{summary.next.map(n=><li key={n.number}>K {n.number} · {t('groupSize',{count:n.persons})}{n.called?` · ${t('shortCalled')}`:n.warned?` · ${t('shortSoon')}`:''}</li>)}</ul></div>}
 {displayed&&<div className="rounded-xl border-2 border-brand p-3 text-center" data-testid="private-desk-qr"><p className="text-xl font-black">K {displayed.number}</p><p className="text-sm">{t('privateHint')}</p><img className="mx-auto w-56 max-w-full rounded-lg bg-white" src={displayed.qr} alt={t('privateQr')}/><code className="block break-all select-all text-sm">{issued?.number===displayed.number?issued.code.match(/.{1,4}/g)?.join(' '):null}</code><button className="btn-ghost mt-2" onClick={clearDisplay}>{t('clearDisplay')}</button></div>}
 </>}
 {message&&<p role="status" className="text-sm font-bold">{message}</p>}</section>
}
