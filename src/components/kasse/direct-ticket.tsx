"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { kasseDirectTicket } from "@/lib/actions/kasse";

export function DirectTicket({event,rehearsal,entryOpen,afterAdmit}:{event:string;rehearsal:boolean;entryOpen:boolean;afterAdmit:()=>Promise<unknown>}) {
  const t=useTranslations("Kasse");
  const [code,setCode]=useState("");
  const [ticket,setTicket]=useState<{ticketCode:string;persons:number;admitted:boolean} | null>(null);
  const [error,setError]=useState("");
  const [success,setSuccess]=useState(false);
  const [pending,start]=useTransition();
  function submit(admit:boolean) {
    setError(""); setSuccess(false);
    if (!admit) setTicket(null);
    const value=(admit ? ticket?.ticketCode : code.trim()) ?? "";
    start(async ()=>{
      try {
        const res=await kasseDirectTicket({event,rehearsal,code:value,admit});
        if ("error" in res) { setError(res.error); if(admit) setTicket(null); return; }
        setTicket(res); setSuccess(admit);
        if(admit) await afterAdmit();
      } catch {
        setError("unavailable");
      }
    });
  }
  return <section className="card space-y-2">
    <h2 className="text-xl font-bold">{t("directAdmission")}</h2>
    <form className="flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();submit(false);}}>
      <label className="min-w-44 flex-1"><span className="label">{t("ticketCode")}</span>
        <input className="input" value={code} autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={32}
          disabled={pending} onChange={e=>{setCode(e.target.value);setTicket(null);setError("");setSuccess(false);}}/>
      </label>
      <button type="submit" className="btn-ghost min-h-11" disabled={pending||!code.trim()}>{t("checkTicket")}</button>
    </form>
    {error&&<p role="alert" className="error">{t.has(`errors.${error}`)?t(`errors.${error}`):t("errors.unavailable")}</p>}
    {ticket&&<p role="status"><strong>{t("personCount",{persons:ticket.persons})}</strong>
      {ticket.admitted&&` · ${t(success?"ticketAdmitted":"errors.ticket_used")}`}
    </p>}
    {ticket&&!ticket.admitted&&<button type="button" className="btn-primary min-h-11" disabled={pending||!entryOpen} onClick={()=>submit(true)}>{t("admitPaid")}</button>}
    {ticket&&!ticket.admitted&&!entryOpen&&<p className="text-xs">{t("errors.entry_closed")}</p>}
  </section>;
}
