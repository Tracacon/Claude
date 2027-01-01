"use client";
import {useEffect,useRef,useState,useCallback} from "react";
import {readRemoteMonitorClient,setRemoteMonitorClient} from "@/lib/monitor-remote-client";
import type {RemoteMonitorState,RemoteMonitorError} from "@/lib/monitor-remote";
export type RemoteState=RemoteMonitorState | RemoteMonitorError | null;
export function useRemoteMonitor(event:string,rehearsal:boolean,lane:"desk"|"entry",heartbeat?:{full:boolean;offline:boolean;sound?:boolean;volume?:number},enabled=true){
 const key=`${event}:${rehearsal}:${lane}`;
 const [snapshot,setSnapshot]=useState<{key:string;state:RemoteState}|null>(null),seq=useRef(0),host=useRef(heartbeat);
 useEffect(()=>{host.current=heartbeat;},[heartbeat]);
 const invalidate=useCallback(()=>{++seq.current;},[]);
 const refresh=useCallback(async()=>{
  if(!enabled)return;const n=++seq.current;
  try{
   const r=await readRemoteMonitorClient({event,rehearsal,lane},host.current?{...host.current,full:!!document.fullscreenElement}:undefined);
   if(n===seq.current)setSnapshot({key,state:r});
  }catch{if(n===seq.current)setSnapshot({key,state:{error:"unavailable"}});}
 },[event,rehearsal,lane,key,enabled]);
 useEffect(()=>{if(!enabled)return;let stopped=false,timer:ReturnType<typeof setTimeout>;
 async function poll(){await refresh();if(!stopped)timer=setTimeout(poll,document.hidden&&!host.current?8000:2500);}
 void poll();return()=>{stopped=true;clearTimeout(timer);invalidate();};},[refresh,enabled,invalidate]);
 const change=useCallback(async(action:"notice"|"sound"|"volume"|"clear",value?:number,number?:number)=>{try{const r=await setRemoteMonitorClient({event,rehearsal,lane,action,value,number});await refresh();return r;}catch{return {error:"unavailable" as const,code:"CONNECTION"};}},[event,rehearsal,lane,refresh]);
 return {state:snapshot?.key===key?snapshot.state:null,refresh,change};
}
