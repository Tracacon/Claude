"use client";
import {useCallback,useEffect,useRef,useState,type RefObject} from "react";
import {HallTickBuffer,HALL_BATCH_INTERVAL,HALL_FIRST_DELAY,HALL_LATE_AFTER,hallSendDelay,loadHallTicks,saveHallTick,removeHallTick,type HallDelta,type HallTick,type SavedHallTick} from "@/lib/hall-ticks";

type Send=(ops:HallTick[])=>Promise<{error?:string}|void>;
type View={scope:string|null;count:number;delta:number;fresh:number;error:string;storageWarning:boolean;restored:boolean;acks:number};
const empty:View={scope:null,count:0,delta:0,fresh:0,error:"",storageWarning:false,restored:false,acks:0};

/** One local queue per event, mode, station and verified user/guest. A lost response retries the same UUIDs. */
export function useHallTicks(scope:string|null,send:Send,pendingRef:RefObject<boolean>){
  const [view,setView]=useState<View>(empty);
  const buffer=useRef(new HallTickBuffer());
  const scopeRef=useRef<string|null>(null);
  const sendRef=useRef(send);
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const lastOrder=useRef(0);
  const lastWrite=useRef(0);
  const retryDelay=useRef(HALL_BATCH_INTERVAL);
  const acks=useRef(0);
  const [lateAt,setLateAt]=useState(-1);
  const busy=useRef(false);
  const blocked=useRef(false);
  const error=useRef("");
  const storageWarning=useRef(false);
  const restoredPending=useRef(false);
  useEffect(()=>{sendRef.current=send;},[send]);

  const publish=useCallback(()=>{
    pendingRef.current=buffer.current.pending>0;
    setView({scope:scopeRef.current,count:buffer.current.pending,delta:buffer.current.delta,fresh:buffer.current.freshDelta,error:error.current,storageWarning:storageWarning.current,restored:restoredPending.current,acks:acks.current});
  },[pendingRef]);
  // Recurring drain keeps at most one network request in flight. The first tap after a pause goes out
  // at once; while tapping continues, a request starts no more frequently than every three seconds. A failed request never removes an operation from the buffer.
  useEffect(()=>{
    let cancelled=false;
    const clear=()=>{if(timer.current!==null){clearTimeout(timer.current);timer.current=null;}};
    clear();scopeRef.current=scope;buffer.current=new HallTickBuffer();busy.current=false;blocked.current=false;
    error.current="";storageWarning.current=false;restoredPending.current=false;retryDelay.current=HALL_BATCH_INTERVAL;
    pendingRef.current=false;
    const schedule=(delay:number)=>{
      clear();
      if(!scope||cancelled||!buffer.current.pending||busy.current||blocked.current)return;
      timer.current=setTimeout(()=>void flush(),hallSendDelay(delay,lastWrite.current,Date.now()));
    };
    async function flush(){
      timer.current=null;
      if(cancelled||!scope||busy.current||blocked.current||!buffer.current.pending)return;
      const batch=buffer.current.batch();
      busy.current=true;lastWrite.current=Date.now();error.current="";publish();
      let result:Awaited<ReturnType<Send>>;
      try{result=await sendRef.current(batch);}catch{result={error:"unavailable"};}
      // Navigation must not discard a confirmed response. Remove exactly that old scope's persisted IDs,
      // but never update the new component's state or queue if it has switched.
      if(!result?.error){
        for(const op of batch)try{removeHallTick(localStorage,scope,op.op);}catch{storageWarning.current=true;}
      }
      if(cancelled)return;
      busy.current=false;
      if(result?.error){
        error.current=result.error;
        blocked.current=result.error!=="unavailable";
        retryDelay.current=Math.min(60000,retryDelay.current*2);
      }else {
        buffer.current.acknowledge(batch);restoredPending.current=buffer.current.restored;retryDelay.current=HALL_BATCH_INTERVAL;acks.current++;
      }
      publish();
      schedule(result?.error?retryDelay.current:0);
    }
    const restore=setTimeout(()=>{
      if(scope){
        try{
          const restored=loadHallTicks(localStorage,scope);
          buffer.current=new HallTickBuffer(restored);
          restoredPending.current=restored.length>0;
          lastOrder.current=Math.max(lastOrder.current,...restored.map(x=>x.order));
        }catch{storageWarning.current=true;error.current="unavailable";blocked.current=true;}
      }
      publish();schedule(HALL_BATCH_INTERVAL);
    },0);
    const wake=()=>schedule(HALL_FIRST_DELAY);
    const retry=()=>{blocked.current=false;error.current="";retryDelay.current=HALL_BATCH_INTERVAL;publish();schedule(0);};
    window.addEventListener("online",wake);
    window.addEventListener("tc-hall-tick",wake);
    window.addEventListener("tc-hall-retry",retry);
    return()=>{cancelled=true;clear();clearTimeout(restore);window.removeEventListener("online",wake);window.removeEventListener("tc-hall-tick",wake);window.removeEventListener("tc-hall-retry",retry);};
  },[scope,pendingRef,publish]);
  useEffect(()=>{
    if(!view.count)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};
    window.addEventListener("beforeunload",warn);
    return()=>window.removeEventListener("beforeunload",warn);
  },[view.count]);

  // No acknowledgement for a while although taps are waiting: no longer the normal short moment.
  const waiting=view.count>0;
  useEffect(()=>{
    if(!waiting)return;
    const id=setTimeout(()=>setLateAt(view.acks),HALL_LATE_AFTER);
    return()=>clearTimeout(id);
  },[waiting,view.acks]);

  const enqueue=useCallback((delta:HallDelta,confirmed:number)=>{
    const current=scopeRef.current;
    if(!current||current!==scope||view.scope!==scope||blocked.current)return false;
    if(delta===-1 && (restoredPending.current||confirmed+buffer.current.delta<1))return false;
    lastOrder.current=Math.max(Date.now()*1000,lastOrder.current+1);
    const operation:SavedHallTick={op:crypto.randomUUID(),delta,order:lastOrder.current};
    try{saveHallTick(localStorage,current,operation);}catch{storageWarning.current=true;publish();return false;}
    buffer.current.add(operation);publish();
    // Do not restart the timer for each tap: steady streams still flush every three seconds.
    if(timer.current===null&&!busy.current&&!blocked.current)window.dispatchEvent(new Event("tc-hall-tick"));
    return true;
  },[scope,view.scope,publish]);
  const retry=useCallback(()=>window.dispatchEvent(new Event("tc-hall-retry")),[]);
  return {...view,late:waiting&&(!!view.error||view.storageWarning||view.restored||lateAt===view.acks),shown:scope===view.scope?view.fresh:0,ready:scope!==null&&scope===view.scope&&!view.storageWarning&&(!view.error||view.error==="unavailable"),enqueue,retry};
}
