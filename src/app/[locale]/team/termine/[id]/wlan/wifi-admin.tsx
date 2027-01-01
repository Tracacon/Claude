"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { wifiRequest } from "@/components/event-wifi";

type Audience = "guest" | "dealer" | "team";
type Config = { audience: Audience; ssid: string; password: string; enabled: boolean; public_approved: boolean; available_from: string; available_until: string };
const audiences: Audience[] = ["guest", "dealer", "team"];
function localDate(iso: string) {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0,16);
}
export function WifiAdmin({eventId,start,end}:{eventId:string;start:string;end:string}) {
  const t = useTranslations("EventWifi");
  const [rows,setRows] = useState<Config[] | null>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState(false);
  async function load() {
    setBusy(true);setError(false);
    try {
      const current: Config[]=await wifiRequest(eventId,{action:"admin"});
      setRows(audiences.map(a=>current.find(n=>n.audience===a)??{
        audience:a,ssid:"",password:"",enabled:false,public_approved:false,
        available_from:new Date(Date.parse(start)-4*3600000).toISOString(),
        available_until:new Date(Date.parse(end)+3600000).toISOString(),
      }));
    } catch {setError(true);}
    finally {setBusy(false);}
  }
  if (!rows) return <section className="card space-y-3">
    <p>{t("explain")}</p>
    <button type="button" disabled={busy} className="btn-primary min-h-11" onClick={load}>{t("manage")}</button>
    {error && <p role="alert">{t("error")}</p>}
  </section>;
  return <div className="space-y-3"><p className="text-sm text-cream/70">{t("explain")}</p>
    {rows.map(row=><WifiForm key={row.audience} eventId={eventId} initial={row}/>)}
  </div>;
}
function WifiForm({eventId,initial}:{eventId:string;initial:Config}) {
  const t=useTranslations("EventWifi");
  const [row,setRow]=useState(initial);
  const [status,setStatus]=useState<"idle"|"saving"|"saved"|"error">("idle");
  const [reveal,setReveal]=useState(false);
  const set=(p:Partial<Config>)=>{setRow(r=>({...r,...p}));setStatus("idle");};
  async function save(e:React.FormEvent) {
    e.preventDefault();setStatus("saving");
    try { await wifiRequest(eventId,{action:"save",...row});setStatus("saved"); }
    catch {setStatus("error");}
  }
  return <form className="card space-y-3" autoComplete="off" onSubmit={save}>
    <h2 className="text-lg font-bold">{t(row.audience)}</h2>
    <label className="block space-y-1"><span>{t("ssid")}</span>
      <input className="input w-full" value={row.ssid} onChange={e=>set({ssid:e.target.value})} maxLength={32} required={row.enabled}/>
    </label>
    <label className="block space-y-1"><span>{t("password")}</span>
      <input className="input w-full" type={reveal?"text":"password"} autoComplete="new-password" value={row.password} maxLength={128} onChange={e=>set({password:e.target.value})}/>
    </label>
    <label className="flex gap-2 items-center min-h-11"><input type="checkbox" checked={reveal} onChange={e=>setReveal(e.target.checked)}/>{t("reveal")}</label>
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="block min-w-0 space-y-1"><span>{t("from")}</span>
        <input type="datetime-local" className="input w-full" required value={localDate(row.available_from)} onChange={e=>{if(e.target.value)set({available_from:new Date(e.target.value).toISOString()});}}/>
      </label>
      <label className="block min-w-0 space-y-1"><span>{t("until")}</span>
        <input type="datetime-local" className="input w-full" required value={localDate(row.available_until)} onChange={e=>{if(e.target.value)set({available_until:new Date(e.target.value).toISOString()});}}/>
      </label>
    </div>
    {row.audience==="guest"&&<label className="flex gap-2 items-start min-h-11"><input type="checkbox" checked={row.public_approved} onChange={e=>set({public_approved:e.target.checked,...(!e.target.checked?{enabled:false}:{})})}/>{t("approve")}</label>}
    <label className="flex gap-2 items-center min-h-11"><input type="checkbox" checked={row.enabled} disabled={row.audience==="guest"&&!row.public_approved}
      onChange={e=>set({enabled:e.target.checked})}/>{t("enabled")}</label>
    <p className="text-xs text-cream/70">{t("deleteHint")}</p>
    <button type="submit" className="btn-primary min-h-11 w-full sm:w-auto" disabled={status==="saving"}>{t("save")}</button>
    {status==="saved"&&<p role="status">{t("saved")}</p>}
    {status==="error"&&<p role="alert">{t("error")}</p>}
  </form>;
}
