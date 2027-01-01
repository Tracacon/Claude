"use client";
import {useEffect,useState} from 'react';
import {subscribeDeskDisplay,type DeskHandoffDisplay} from '@/lib/desk-handoff-display';
export function useDeskDisplay(event:string,rehearsal:boolean,lane:"desk"|"entry"="desk"){
 const [value,setValue]=useState<DeskHandoffDisplay|null>(null);
 useEffect(()=>{const timer=setTimeout(()=>setValue(null),0);let stop:(()=>void)|undefined;const start=setTimeout(()=>{stop=subscribeDeskDisplay(event,rehearsal,setValue,lane);},1);return()=>{clearTimeout(timer);clearTimeout(start);stop?.();};},[event,rehearsal,lane]);return value;
}
