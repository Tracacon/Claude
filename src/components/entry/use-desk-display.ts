"use client";
import {useEffect,useState} from 'react';
import {useLocale} from 'next-intl';
import QRCode from 'qrcode';
import {subscribeDeskDisplay,type DeskHandoffDisplay} from '@/lib/desk-handoff-display';
import {remoteHandoffPath} from '@/lib/monitor-remote';
import {useRemoteMonitor,type RemoteState} from './use-remote-monitor';
export function useDeskDisplay(event:string,rehearsal:boolean,lane:"desk"|"entry"="desk",remoteState?:RemoteState){
 const own=useRemoteMonitor(event,rehearsal,lane,undefined,remoteState===undefined);
 const remote=remoteState===undefined?own.state:remoteState;
 const locale=useLocale(),[local,setLocal]=useState<DeskHandoffDisplay|null>(null),[value,setValue]=useState<(DeskHandoffDisplay&{code:string})|null>(null);
 useEffect(()=>{const timer=setTimeout(()=>setLocal(null),0);let stop:(()=>void)|undefined;const start=setTimeout(()=>{stop=subscribeDeskDisplay(event,rehearsal,setLocal,lane);},1);return()=>{clearTimeout(timer);clearTimeout(start);stop?.();};},[event,rehearsal,lane]);
 const handoff=remote&&!("error"in remote)?remote.handoff:null;
 const code=handoff?.code,number=handoff?.number,to=handoff?.to;
 useEffect(()=>{if(!code||number===undefined||to===undefined)return;const path=remoteHandoffPath(locale,event,rehearsal,lane,code);if(!path)return;let active=true;void QRCode.toDataURL(window.location.origin+path,{width:400,margin:4}).then(qr=>{if(active)setValue({number,to,qr,code});}).catch(()=>{});return()=>{active=false;};},[locale,event,rehearsal,lane,code,number,to]);
 // Only missing migration permits the backwards-compatible same-computer mode; auth/network errors never show stale secret.
 if(remote&&"error"in remote&&remote.error==="missing")return local;
 return code&&value?.code===code&&value.number===number?value:null;
}
