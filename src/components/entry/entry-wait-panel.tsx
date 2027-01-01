"use client";
/* eslint-disable @next/next/no-img-element -- locally generated queue verification QR */
import {useCallback,useEffect,useState,useRef,useTransition} from 'react';
import {useTranslations} from 'next-intl';
import QRCode from 'qrcode';
import {entryWaitLogin,entryWaitRedeem,entryWaitStatus} from '@/lib/actions/entry-wait';
import {deskCode,newDeskCode,validDeskCode} from '@/lib/desk-wait';
import {entryRange,entryScanPayload,type EntryWaitStatus} from '@/lib/entry-wait';
import {rememberWaitlist,waitlistHref} from '@/lib/waitlist-links';
import {Link} from '@/i18n/navigation';
import {PushSettings} from '@/components/push-settings';
export function EntryWaitPanel({event,rehearsal,signedIn,pushAvailable,source='entry',deskPrivate}:{event:string;rehearsal:boolean;signedIn:boolean;pushAvailable:boolean;source?:'entry'|'desk';deskPrivate?:string|null}){
 const t=useTranslations('EntryWait'),key=`tc.entry.wait.${event}.${rehearsal}`;
 const embedded=source==='desk'&&deskPrivate!==undefined;
 const [active,setActive]=useState<string|null|undefined>(source==='desk'&&deskPrivate!==undefined?deskPrivate:undefined),[input,setInput]=useState(''),[state,setState]=useState<EntryWaitStatus|null>(null),[qr,setQr]=useState<{code:string;image:string}|null>(null),[error,setError]=useState(''),[offline,setOffline]=useState(false),[showPush,setShowPush]=useState(false),[pending,start]=useTransition();const seq=useRef(0),inFlight=useRef(false),readController=useRef<AbortController|null>(null);
 const redeem=useCallback(async(handoff:string)=>{let secret=newDeskCode();const pendingKey=`${key}.handoff`;try{const p=JSON.parse(localStorage.getItem(pendingKey)??'null');if(p?.handoff===handoff&&validDeskCode(p.secret))secret=p.secret;localStorage.setItem(pendingKey,JSON.stringify({handoff,secret}));}catch{}const r=await entryWaitRedeem({event,rehearsal,handoff,privateCode:secret});if('error'in r){setError(t(r.error==='claimed'?'claimed':'invalid'));return;}try{localStorage.setItem(key,secret);localStorage.removeItem(pendingKey);if(location.hash)history.replaceState(history.state,'',location.pathname+location.search);}catch{}rememberWaitlist({event,rehearsal,lane:'entry',paid:false},false,true);setActive(secret);setError('');},[event,rehearsal,key,t]);
 useEffect(()=>{const timer=setTimeout(()=>{if(source==='desk'){if(deskPrivate!==undefined){setActive(deskPrivate);return;}try{const local=localStorage.getItem(`tc.desk.wait.${event}.${rehearsal}`);if(local&&validDeskCode(local)){setActive(local);return;}}catch{}if(signedIn)setActive(null);return;}try{const handoff=new URLSearchParams(location.hash.slice(1)).get('einlass');if(handoff&&validDeskCode(deskCode(handoff))){setInput(deskCode(handoff));void redeem(deskCode(handoff)).catch(()=>setError(t('offline')));return;}const local=localStorage.getItem(key);if(local&&validDeskCode(local)){setActive(local);return;}}catch{}if(signedIn)setActive(null);},0);return()=>clearTimeout(timer)},[source,deskPrivate,signedIn,key,redeem,t,event,rehearsal]);
 const refresh=useCallback(async(c:string|null,action:'read'|'bind'|'mute'='read')=>{
  // A busy tab/focus event must not overlap a poll or supersede a bind/mute mutation.
  if(action==='read'&&inFlight.current)return;
  readController.current?.abort();
  const n=++seq.current;inFlight.current=true;
  const controller=action==='read'?new AbortController():null;readController.current=controller;
  const timeout=controller?setTimeout(()=>controller.abort(),6000):null;
  try{
   const r:EntryWaitStatus|{error:string}=controller?await fetch(`/api/entry-wait/${event}`,{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',credentials:'same-origin',body:JSON.stringify({rehearsal,source,code:c}),signal:controller.signal}).then(v=>v.json()):await entryWaitStatus({event,rehearsal,source,code:c,action});
   if(n!==seq.current)return;
   if('error'in r){if(r.error==='unavailable'){setOffline(true);setError(t('offline'));}else if(action!=='read')setError(t('invalid'));else {setState(null);if(source==='entry'&&c)setError(t('invalid'));}return;}
   setOffline(false);setError('');setState(r);rememberWaitlist({event,rehearsal,lane:source,paid:source==='desk'||r.paid},['finished','resolved','void'].includes(r.status));if(action==='bind')setShowPush(true);
  }catch{if(n===seq.current){setOffline(true);setError(t('offline'));}}
  finally{if(timeout)clearTimeout(timeout);if(n===seq.current){inFlight.current=false;readController.current=null;}}
 },[event,rehearsal,source,t]);
 // Jitter keeps hundreds of phones from polling in lockstep. The first status
 // check remains immediate; focus/pageshow refreshes skip any pending request.
 useEffect(()=>{if(active===undefined)return;const invalidate=()=>{seq.current++;readController.current?.abort();readController.current=null;inFlight.current=false};const a=setTimeout(()=>void refresh(active),0),b=setInterval(()=>{if(!document.hidden)void refresh(active)},12000+Math.floor(Math.random()*3000));const visible=()=>{if(!document.hidden)void refresh(active)};document.addEventListener('visibilitychange',visible);window.addEventListener('pageshow',visible);return()=>{invalidate();clearTimeout(a);clearInterval(b);document.removeEventListener('visibilitychange',visible);window.removeEventListener('pageshow',visible)}},[active,refresh]);
 useEffect(()=>{let stale=false;const code=state?.scanCode;if(code)void QRCode.toDataURL(entryScanPayload(code),{width:320,margin:4}).then(v=>{if(!stale)setQr({code,image:v})}).catch(()=>{});return()=>{stale=true}},[state?.scanCode]);
 if(embedded&&!state)return null;
 const terminal=state&&['finished','resolved','void'].includes(state.status);
 return <section className="card space-y-3" data-testid="entry-wait-guest"><h2 className="text-lg font-extrabold">{t('guestTitle')}</h2>
 {!state&&source==='desk'&&<><p className="text-sm">{t('deskRecovery')}</p><Link className="btn-ghost min-h-11" href={waitlistHref({event,rehearsal,lane:'desk',paid:false})}>{t('backToDesk')}</Link></>}
 {!state&&source==='entry'&&<><p className="text-sm">{t('guestHint')}</p><label className="block"><span className="label">{t('personalCode')}</span><input className="input font-mono" autoComplete="off" value={input} onChange={e=>setInput(e.target.value.toUpperCase())}/></label><button disabled={pending||!validDeskCode(deskCode(input))} className="btn-primary" onClick={()=>start(()=>redeem(deskCode(input)))}>{t('redeem')}</button></>}
 {state&&<><div className={`rounded-xl border-2 p-3 text-center ${state.status==='called'&&!offline?'border-ok bg-ok/15':'border-brand'}`} aria-live="polite"><p className="text-sm font-bold">{state.deskNumber?`K ${state.deskNumber} → `:''}{t('entryPlace')}</p><strong className="text-3xl font-black">{entryRange(state.from,state.to)||t('noNumber')}</strong><p>{t('group',{count:state.persons})}</p><p className="font-bold">{offline?t('offline'):t(`status.${state.status}`)}</p>{state.paid&&<p className="text-ok font-bold">{t('paid')}</p>}{state.checked&&<p className="text-sm">{t('checked')}</p>}{state.ready>0&&!offline&&<p>{t('ready',{count:state.ready})}</p>}</div>
 {!terminal&&!offline&&qr&&qr.code===state.scanCode&&<div className="text-center"><img className="w-44 mx-auto rounded-lg bg-white" src={qr.image} alt={t('verificationQr')}/><p className="text-sm font-bold">{t('verificationHint')}</p><code className="break-all text-xs">{entryScanPayload(state.scanCode)}</code></div>}
 {!terminal&&!rehearsal&&!offline&&pushAvailable&&<div className="space-y-2">{signedIn?<><button className="btn-primary" disabled={pending} onClick={()=>state.notify?setShowPush(true):start(()=>refresh(active??null,'bind'))}>{t(state.notify?'pushSettings':'pushOptIn')}</button>{state.notify&&<button className="btn-ghost" disabled={pending} onClick={()=>start(()=>refresh(active??null,'mute'))}>{t('mute')}</button>}{showPush&&<PushSettings available={pushAvailable}/>}</>:<button className="btn-primary" onClick={()=>start(()=>entryWaitLogin(event,source))}>{t('login')}</button>}</div>}
 </>}{error&&<p role="status" className="text-sm font-bold">{error}</p>}</section>
}
