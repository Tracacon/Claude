"use client";
import { readEntryWaitSummary as entryWaitSummary } from "@/lib/team-state-client";
/* eslint-disable @next/next/no-img-element -- locally generated QR */
import {useEffect,useState,useTransition,useCallback} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import QRCode from 'qrcode';
import {issueAttempt,type IssueAttempt} from '@/lib/issue-retry';
import {OpenIssue,useOpenIssue} from './open-issue';
import {entryRange,type EntryWaitView} from '@/lib/entry-wait';
import {entryWaitConfigure,entryWaitIssue,entryWaitWarn} from '@/lib/actions/entry-wait';
import {useDeskDisplay} from "./use-desk-display";
import {setRemoteMonitorClient as setRemoteMonitor} from "@/lib/monitor-remote-client";
import {publishDeskDisplay} from '@/lib/desk-handoff-display';
export function EntryWaitControl({event,rehearsal,enabled,onEnabledChange,canIssue}:{event:string;rehearsal:boolean;enabled:boolean;onEnabledChange:(x:boolean)=>void;canIssue:boolean}){
 const t=useTranslations('EntryWait'),locale=useLocale();const [persons,setPersons]=useState(1),[pending,start]=useTransition(),[error,setError]=useState(''),[groups,setGroups]=useState<EntryWaitView[]>([]),[last,setLast]=useState<{from:number;to:number;qr:string;handoff:string}|null>(null);
 const displayed=useDeskDisplay(event,rehearsal,'entry');
 const key=`tc.entry.issue.${event}.${rehearsal}`;const {open,setOpen,remember,forget}=useOpenIssue(key);
 const refresh=useCallback(async()=>{try{const r=await entryWaitSummary({event,rehearsal});if(Array.isArray(r))setGroups(r);}catch{}},[event,rehearsal]);
 useEffect(()=>{if(!enabled)return;const a=setTimeout(()=>void refresh(),0),b=setInterval(()=>{if(!document.hidden)void refresh()},5000);return()=>{clearTimeout(a);clearInterval(b)}},[enabled,refresh]);
 function issue(again:IssueAttempt|null){start(async()=>{
  const p=issueAttempt(again,again?.persons??persons);
  try{setError('');remember(p);
   const r=await entryWaitIssue({event,rehearsal,...p});
   if('error'in r&&r.error!=='unavailable'){forget();setError(t('issueError'));return;}
   if('error'in r||r.from===null||r.to===null){setOpen(p);return;}
   const qr=await QRCode.toDataURL(`${window.location.origin}/${locale}/einlass/${event}${rehearsal?'?probe=1':''}#einlass=${p.handoff}`,{width:400,margin:4});
   setLast({from:r.from,to:r.to,qr,handoff:p.handoff});publishDeskDisplay(event,rehearsal,{number:r.from,to:r.to,qr},'entry');
   forget(); // erst jetzt: Ohne angezeigten QR-Code bleibt die Ausgabe offen, auch nach dem Neuladen
   void refresh();
  }catch{setOpen(p)}})}
 function toggle(){start(async()=>{try{setError('');const r=await entryWaitConfigure(event,!enabled);if('error'in r){setError(t('issueError'));return;}onEnabledChange(!enabled);if(enabled){setLast(null);publishDeskDisplay(event,rehearsal,null,'entry');}}catch{setError(t('issueError'))}})}
 function warn(){start(async()=>{const r=await entryWaitWarn({event,rehearsal}).catch(()=>({error:'unavailable'}));setError('error'in r?t('warnError'):t('warnSent'));})}
 const active=groups.filter(g=>!['finished','resolved','void'].includes(g.status));
 return <section className="space-y-2" data-testid="entry-wait-control">
 {!rehearsal && !enabled && <button type="button" className="btn-ghost min-h-11 w-full px-2 text-sm" disabled={pending} onClick={toggle}>{t('enable')}</button>}
 {enabled&&<>
 <div className="flex items-center justify-between gap-2"><p className="text-xs font-bold text-brand-ink">{t('control')}</p>
 {!rehearsal&&<details className="relative min-w-0"><summary className="cursor-pointer text-xs font-bold">{t('settings')}</summary><button type="button" className="btn-ghost min-h-11 w-full px-2 text-xs" disabled={pending} onClick={toggle}>{t('disable')}</button></details>}</div>
 <div className="flex items-end gap-2"><label className="w-20 shrink-0 text-xs font-bold">{t('persons')}<input className="input mt-1 px-2 py-2 text-center" type="number" inputMode="numeric" min="1" max="50" value={persons} onChange={e=>setPersons(Math.max(1,Math.min(50,Math.trunc(Number(e.target.value)||1))))}/></label>
 <button type="button" className="btn-primary min-h-11 min-w-0 flex-1 px-2 text-sm leading-tight" disabled={pending||!canIssue||open!==null} onClick={()=>issue(null)}>{t('issue')}</button></div>
 {open&&<OpenIssue attempt={open} pending={pending} onRetry={()=>issue(open)} onNew={forget}/>}
 {!canIssue&&<p className="text-xs text-cream/75">{t('issueLater')}</p>}
 {displayed&&<div className="rounded-xl border-2 border-brand p-2 text-center" data-testid="entry-private-qr"><p className="text-xl font-black">{entryRange(displayed.number,displayed.to??displayed.number)}</p><img className="mx-auto w-44 max-w-full" src={displayed.qr} alt={t('qr')}/><code className="text-sm break-all">{last?.from===displayed.number?last.handoff.match(/.{1,4}/g)?.join(' '):null}</code><button type="button" className="btn-ghost min-h-11 w-full px-2 text-sm" onClick={()=>{setLast(null);publishDeskDisplay(event,rehearsal,null,'entry');void setRemoteMonitor({event,rehearsal,lane:'entry',action:'clear',number:displayed.number}).then(r=>{if('error'in r&&r.error!=='missing')setError(t('issueError'));});}}>{t('hide')}</button></div>}
 <button type="button" className="btn-ghost min-h-11 w-full px-2 text-sm" disabled={pending} onClick={warn}>{t('warn')}</button>
 <details className="rounded-lg border border-line p-2"><summary className="cursor-pointer py-1 text-sm font-bold">{t('linked')} ({active.length})</summary>{active.length===0?<p className="mt-1 text-xs">{t('empty')}</p>:<ul className="mt-1 max-h-48 space-y-1 overflow-y-auto text-sm" tabIndex={0} aria-label={t("linked")} data-testid="entry-linked-list">{active.map((g,i)=><li className="rounded border border-line p-2" key={`${g.deskNumber??'e'}-${g.from??i}-${i}`}><b>{g.deskNumber?`K ${g.deskNumber} → `:''}{entryRange(g.from,g.to)||t('noNumber')}</b> · {t('group',{count:g.persons})} · {t(`status.${g.status}`)} {g.paid&&<span className="text-ok font-bold">{t('paid')}</span>}</li>)}</ul>}</details>
 </>}{error&&<p role="status" className="text-sm font-bold">{error}</p>}</section>
}
