"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { kasseEntryBlockAction, kasseEntryBlocks } from "@/lib/actions/kasse";
import type { KasseBlocks } from "@/lib/kasse";

export function PaidBlocks({event,rehearsal,entryOpen,limit}:{event:string;rehearsal:boolean;entryOpen:boolean;limit:number}) {
  const t = useTranslations("Kasse");
  const [data,setData] = useState<KasseBlocks | null>(null);
  const [online,setOnline] = useState(false);
  const [now,setNow] = useState(0);
  const [count,setCount] = useState("5");
  const [error,setError] = useState("");
  const [checkOnly,setCheckOnly] = useState(false);
  const [pending,start] = useTransition();
  const version = useRef({value:0});
  const offset = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++version.current.value;
    try {
      const result = await kasseEntryBlocks({event,rehearsal});
      if (id !== version.current.value) return;
      setOnline(!("error" in result));
      if (!("error" in result)) {
        offset.current=Date.parse(result.serverNow)-Date.now();
        setNow(Date.now()+offset.current);
        setData(result);
      }
    } catch { if(id===version.current.value) setOnline(false); }
  },[event,rehearsal]);
  useEffect(() => {
    const ownVersion=version.current;
    const tick=()=>setNow(Date.now()+offset.current);
    const initial=setTimeout(()=>void refresh(),0);
    const timer=setInterval(tick,1000);
    const poll=setInterval(()=>{if(!document.hidden) void refresh();},2500);
    return ()=>{++ownVersion.value; clearTimeout(initial); clearInterval(timer); clearInterval(poll);};
  },[refresh]);
  const current = data?.current ?? 0;
  const active = data?.open.filter(g=>g.block===current && g.called) ?? [];
  const previous = [...new Set((data?.open ?? []).filter(g=>g.block<current || !g.called).map(g=>g.block))];
  const wait = active.length && data?.nextAfter ? Math.max(0, Math.ceil((Date.parse(data.nextAfter)-now)/1000)) : 0;
  const size = Number(count);
  const enabled = online && entryOpen && !pending;
  function command(action:"call"|"admit",value:number) {
    setError("");
    start(async () => {
      try {
        const res = await kasseEntryBlockAction({event,rehearsal,action,value,expected:current});
        if ("error" in res) setError(res.error);
        await refresh();
      } catch { setError("unavailable"); }
    });
  }
  const rows=(groups:KasseBlocks["open"],locked:boolean)=>groups.map(g=><li key={g.number} className="flex flex-wrap items-center justify-between gap-2 border-b border-cream/20 pb-2">
    <strong>{t("paidGroup",{number:g.number,persons:g.persons})}</strong>
    <button className="btn-ghost min-h-11" type="button" disabled={!enabled||locked} onClick={()=>command("admit",g.number)}>{t("admitPaid")}</button>
  </li>);
  return <section className="card space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-bold">{t("paidAdmission")}</h2>
      <button type="button" className="btn-ghost min-h-11" aria-pressed={checkOnly} onClick={()=>setCheckOnly(!checkOnly)}>
        {t(checkOnly ? "showCalls" : "onlyCheck")}
      </button>
    </div>
    <p>{t("wholeGroup")}</p>
    {!online && <p className="error">{t("queueUpdate")}</p>}
    {error && <p role="alert" className="error">{t.has(`errors.${error}`) ? t(`errors.${error}`) : t("errors.unavailable")}</p>}
    {data && <>
      {!checkOnly && <div className="flex flex-wrap items-end gap-2">
        <label><span className="label">{t("blockSize")}</span><input className="input w-24" type="number" min={1} max={limit} value={count} onChange={e=>setCount(e.target.value)}/></label>
        <button type="button" className="btn-primary min-h-11" disabled={!enabled || !Number.isInteger(size) || size<1 || size>limit || data.waiting===0 || wait>0} onClick={()=>command("call",size)}>{t("callBlock")}</button>
      </div>}
      <p>{t("blockWaiting",{count:data.waiting})}{wait > 0 && ` · ${t("blockWait",{seconds:wait})}`}</p>
      <h3 className="font-bold">{t("currentBlock",{number:current || "–"})}</h3>
      <p aria-live="polite">{t("stillOpen", { groups: active.length, persons: active.reduce((sum,g) => sum + g.persons, 0) })}</p>
      {!entryOpen && <p className="font-bold text-danger">{t("errors.entry_closed")}</p>}
      {active.length ? <ul className="space-y-2">{rows(active,false)}</ul> : <p>{t("blockEmpty")}</p>}
      {previous.map(block=><details key={`${current}-${block}`} className="rounded border border-cream/20 p-3">
        <summary className="cursor-pointer font-bold">{t("previousBlock",{number:block || "–",count:data.open.filter(g=>g.block===block && (g.block<current || !g.called)).length})}</summary>
        <p>{t("blockPriority")}</p>
        <ul className="mt-2 space-y-2">{rows(data.open.filter(g=>g.block===block && (g.block<current || !g.called)),active.length>0)}</ul>
      </details>)}
    </>}
  </section>;
}
