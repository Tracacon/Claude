"use client";
import {useEffect,useState} from "react";
import {useLocale,useTranslations} from "next-intl";
import QRCode from "qrcode";
import {makeHallGuestInvite,hallGuestList,revokeHallGuest} from "@/lib/actions/hall-guest";
import type {HallGuestEntry} from "@/lib/hall-guest";

export function HallGuestInvite({event,rehearsal}:{event:string;rehearsal:boolean}){
  const t=useTranslations("HallGuest"),locale=useLocale();
  const [ready,setReady]=useState(false);
  useEffect(()=>{const timer=setTimeout(()=>setReady(true),0);return()=>clearTimeout(timer);},[]);
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [guests,setGuests]=useState<HallGuestEntry[]>([]);
  const [qr,setQR]=useState<{id:string;image:string;url:string;until:string}|null>(null);
  const [now,setNow]=useState(0);
  useEffect(()=>{
    if(!open)return;
    const load=()=>void hallGuestList({event,rehearsal}).then(r=>{if(Array.isArray(r))setGuests(r);else setError(r.error);}).catch(()=>setError("unavailable"));
    const first=setTimeout(load,0),timer=setInterval(load,10000),clock=setInterval(()=>setNow(Date.now()),1000);
    return()=>{clearTimeout(first);clearInterval(timer);clearInterval(clock);};
  },[event,rehearsal,open]);
  async function create(){
    setBusy(true);setError("");setQR(null);
    try{
      const r=await makeHallGuestInvite({event,rehearsal});
      if("error" in r)setError(r.error);
      else {
        const url=`${location.origin}/${locale}/zaehler-gast/${event}#invite=${r.code}`;
        setQR({id:r.id,url,image:await QRCode.toDataURL(url,{width:320,margin:4,errorCorrectionLevel:"M"}),until:r.until});
        setNow(Date.now());
        const l=await hallGuestList({event,rehearsal});if(Array.isArray(l))setGuests(l);
      }
    }catch{setError("unavailable");}
    setBusy(false);
  }
  async function revoke(id:string){
    setBusy(true);setError("");
    try{const r=await revokeHallGuest({event,rehearsal,id});if("error" in r)setError(r.error);else {setQR(null);const l=await hallGuestList({event,rehearsal});if(Array.isArray(l))setGuests(l);}}
    catch{setError("unavailable");}
    setBusy(false);
  }
  const qrExpired=qr&&now>=Date.parse(qr.until);
  const qrRedeemed=qr&&guests.some(g=>g.id===qr.id&&g.redeemed);
  return <section className="card space-y-3">
    <button className="btn-primary min-h-12 w-full" type="button" disabled={!ready} onClick={()=>{setOpen(v=>!v);setQR(null);}} aria-expanded={open}>{t("inviteTitle")}</button>
    {open&&<>
      <p className="text-sm">{t("inviteHelp")}</p>
      <button className="btn-ghost min-h-12 w-full" onClick={()=>void create()} disabled={busy}>{t("newQR")}</button>
      {qr&&!qrExpired&&!qrRedeemed&&<div className="mx-auto max-w-xs space-y-2 text-center">
        {/* Generated locally with a short-lived single-use token; no external QR service. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qr.image} width={320} height={320} alt={t("qrAlt")} className="mx-auto w-full rounded-xl bg-white"/>
        <p className="text-sm font-bold">{t("qrExpires",{seconds:Math.max(0,Math.ceil((Date.parse(qr.until)-now)/1000))})}</p>
        <button type="button" className="btn-ghost min-h-11 w-full" onClick={()=>void navigator.clipboard.writeText(qr.url).catch(()=>setError("unavailable"))}>{t("copy")}</button>
      </div>}
      {qrRedeemed&&<p role="status" className="font-bold text-ok">{t("connected")}</p>}
      {qrExpired&&!qrRedeemed&&<p role="status">{t("errors.expired")}</p>}
      <h3 className="font-bold">{t("guests")}</h3>
      {guests.length===0&&<p className="text-sm text-cream/75">{t("none")}</p>}
      {guests.map(g=><div key={g.id} className="flex items-center justify-between gap-2 rounded-xl border border-line p-2 text-sm"><div><b>Security {g.id.slice(0,4)}</b><p>{g.place?t(`places.${g.place}`):g.redeemed?t("choose"):t("notRedeemed")}</p><p className="text-cream/75">{g.active?t("connected"):t("notConnected")}</p></div>{g.canRevoke&&<button className="btn-ghost min-h-11" disabled={busy} onClick={()=>void revoke(g.id)}>{t("revoke")}</button>}</div>)}
      {error&&<p role="alert" className="error">{t.has(`errors.${error}`)?t(`errors.${error}`):t("errors.unavailable")}</p>}
    </>}
  </section>;
}
