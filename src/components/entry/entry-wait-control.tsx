"use client";
import { readEntryWaitSummary as entryWaitSummary } from "@/lib/team-state-client";
/* eslint-disable @next/next/no-img-element -- locally generated QR */
import {useEffect,useRef,useState,useTransition,useCallback} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import QRCode from 'qrcode';
import {newDeskCode} from '@/lib/desk-wait';
import {entryRange,type EntryWaitView} from '@/lib/entry-wait';
import {entryWaitConfigure,entryWaitIssue,entryWaitWarn} from '@/lib/actions/entry-wait';
import {useDeskDisplay} from "./use-desk-display";
import {setRemoteMonitorClient as setRemoteMonitor} from "@/lib/monitor-remote-client";
import {publishDeskDisplay} from '@/lib/desk-handoff-display';
export function EntryWaitControl({event,rehearsal,enabled,onEnabledChange,canIssue}:{event:string;rehearsal:boolean;enabled:boolean;onEnabledChange:(x:boolean)=>void;canIssue:boolean}){
 const t=useTranslations('EntryWait'),locale=useLocale();const [persons,setPersons]=useState(1),[pending,start]=useTransition(),[error,setError]=useState(''),[groups,setGroups]=useState<EntryWaitView[]>([]),[last,setLast]=useState<{from:number;to:number;qr:string;handoff:string}|null>(null);
 const displayed=useDeskDisplay(event,rehearsal,'entry');
 const key=`tc.entry.issue.${event}.${rehearsal}`;const retry=useRef<{request:string;handoff:string;persons:number}|null>(null);
 const refresh=useCallback(async()=>{try{const r=await entryWaitSummary({event,rehearsal});if(Array.isArray(r))setGroups(r);}catch{}},[event,rehearsal]);
 useEffect(()=>{if(!enabled)return;const a=setTimeout(()=>void refresh(),0),b=setInterval(()=>{if(!document.hidden)void refresh()},5000);return()=>{clearTimeout(a);clearInterval(b)}},[enabled,refresh]);
 function issue(){start(async()=>{try{setError('');if(!retry.current)try{retry.current=JSON.parse(sessionStorage.getItem(key)??'null');}catch{};retry.current??={request:crypto.randomUUID(),handoff:newDeskCode(),persons};const p=retry.current;try{sessionStorage.setItem(key,JSON.stringify(p))}catch{};const r=await entryWaitIssue({event,rehearsal,...p});if('error'in r||r.from===null||r.to===null){setError(t('issueError'));if('error'in r&&r.error!=='unavailable'){retry.current=null;sessionStorage.removeItem(key)}return;}const qr=await QRCode.toDataURL(`${window.location.origin}/${locale}/einlass/${event}${rehearsal?'?probe=1':''}#einlass=${p.handoff}`,{width:400,margin:4});setLast({from:r.from,to:r.to,qr,handoff:p.handoff});publishDeskDisplay(event,rehearsal,{number:r.from,to:r.to,qr},'entry');retry.current=null;try{sessionStorage.removeItem(key)}catch{};void refresh();}catch{setError(t('issueError'))}})}
 function toggle(){start(async()=>{try{setError('');const r=await entryWaitConfigure(event,!enabled);if('error'in r){setError(t('issueError'));return;}onEnabledChange(!enabled);if(enabled){setLast(null);publishDeskDisplay(event,rehearsal,null,'entry');}}catch{setError(t('issueError'))}})}
 function warn(){start(async()=>{const r=await entryWaitWarn({event,rehearsal}).catch(()=>({error:'unavailable'}));setError('error'in r?t('warnError'):t('warnSent'));})}
 const active=groups.filter(g=>!['finished','resolved','void'].includes(g.status));
 return <section className="space-y-3" data-testid="entry-wait-control"><h3 className="font-bold">{t('control')}</h3>
 {!rehearsal&&<button type="button" className={enabled?'btn-ghost min-h-11':'btn-primary min-h-11'} disabled={pending} onClick={toggle}>{t(enabled?'disable':'enable')}</button>}
 {enabled&&<><label className="block text-sm">{t('persons')} <input className="input max-w-24 ml-2" type="number" min="1" max="50" value={persons} onChange={e=>setPersons(Math.max(1,Math.min(50,Math.trunc(Number(e.target.value)||1))))}/></label>
 <div className="flex flex-wrap gap-2"><button className="btn-primary min-h-11" disabled={pending||!canIssue} onClick={issue}>{t('issue')}</button><button className="btn-ghost min-h-11" disabled={pending} onClick={warn}>{t('warn')}</button></div>
 {!canIssue&&<p className="text-xs">{t('issueLater')}</p>}
 {displayed&&<div className="rounded-xl border-2 border-brand p-3 text-center" data-testid="entry-private-qr"><p className="text-xl font-black">{entryRange(displayed.number,displayed.to??displayed.number)}</p><img className="mx-auto w-56 max-w-full" src={displayed.qr} alt={t('qr')}/><code className="text-sm break-all">{last?.from===displayed.number?last.handoff.match(/.{1,4}/g)?.join(' '):null}</code><button type="button" className="btn-ghost block mx-auto" onClick={()=>{setLast(null);publishDeskDisplay(event,rehearsal,null,'entry');void setRemoteMonitor({event,rehearsal,lane:'entry',action:'clear',number:displayed.number}).then(r=>{if('error'in r&&r.error!=='missing')setError(t('issueError'));});}}>{t('hide')}</button></div>}
 <h4 className="font-bold">{t('linked')}</h4>{active.length===0?<p className="text-xs">{t('empty')}</p>:<ul className="space-y-1 text-sm" data-testid="entry-linked-list">{active.slice(0,20).map((g,i)=><li className="rounded border border-line p-2" key={`${g.deskNumber??'e'}-${g.from??i}-${i}`}><b>{g.deskNumber?`K ${g.deskNumber} → `:''}{entryRange(g.from,g.to)||t('noNumber')}</b> · {t('group',{count:g.persons})} · {t(`status.${g.status}`)} {g.paid&&<span className="text-ok font-bold">{t('paid')}</span>}</li>)}</ul>}
 </>}{error&&<p role="status" className="text-sm font-bold">{error}</p>}</section>
}
