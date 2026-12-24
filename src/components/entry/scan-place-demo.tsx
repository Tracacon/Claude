"use client";

/* eslint-disable @next/next/no-img-element -- locally generated, fictitious QR codes only */
import { useEffect, useReducer, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { StageDisplay } from "@/components/event-pass/stage-display";
import { DEMO_PREFIX, frameFor, initialDemo, printTime, reduceDemo, type DemoTicket, type DisplayFrame, type Lane, type PublicResult } from "@/lib/self-check-in-demo";

const channelName = (session: string) => "tracacon-scan-probe-" + session;
const color = {
  waiting: "bg-[#102939] text-white border-[#4de1e7]",
  accepted: "bg-[#084d36] text-white border-[#72efa1]",
  tooEarly: "bg-[#674506] text-white border-[#fcd34d]",
  duplicate: "bg-[#681c31] text-white border-[#ff91a5]",
  invalid: "bg-[#681c31] text-white border-[#ff91a5]",
  stopped: "bg-[#681c31] text-white border-[#ff91a5]",
  offline: "bg-[#401d27] text-white border-[#ff91a5]",
};
const icons = { waiting: "⌗", accepted: "✓", tooEarly: "◷", duplicate: "!", invalid: "×", stopped: "■", offline: "!" };
function ResultCard({ result, lane, large = false }: { result: PublicResult; lane: Lane; large?: boolean }) {
  const t = useTranslations("SelfCheckIn");
  return <div className={`min-w-0 flex flex-col justify-center rounded-2xl border-4 p-4 text-center ${color[result.status]} ${large ? "min-h-64 p-6" : "min-h-52"}`} data-testid={`scan-lane-${lane}`} data-status={result.status} aria-live="polite">
    <p className="text-sm font-extrabold uppercase tracking-widest">{t("lane", { number: lane + 1 })} · {t("badge")}</p>
    <span className={large ? "text-7xl font-black leading-none" : "text-5xl font-black leading-none"} aria-hidden>{icons[result.status]}</span>
    <p className={`mt-2 break-words font-black leading-tight ${large ? "text-[clamp(1.7rem,4vw,4rem)]" : "text-2xl"}`}>{t(`status.${result.status}`)}</p>
    {result.tier && result.age && <p className={large ? "mt-2 text-2xl font-bold" : "mt-2 text-base font-bold"}>{t(`tier.${result.tier}`)} · {t(`age.${result.age}`)}</p>}
    {result.status === "tooEarly" && result.start !== undefined && <p className="mt-1 text-lg font-bold">{t("validFrom", { time: printTime(result.start) })}</p>}
    {result.status === "duplicate" && result.firstLane !== undefined && <p className="mt-1">{t("previousLane", { number: result.firstLane + 1 })}</p>}
    <p className="mt-2 text-sm font-bold">{t(`hint.${result.status}`)}</p>
  </div>;
}

export function ScanPlaceDemo({ tickets }: { tickets: Array<DemoTicket & { image: string }> }) {
  const t = useTranslations("SelfCheckIn");
  const [state, dispatch] = useReducer(reduceDemo, undefined, initialDemo);
  const [lane, setLane] = useState<Lane>(0);
  const [session, setSession] = useState("");
  const [moment, setMoment] = useState(0);
  const [showTickets, setShowTickets] = useState(false);
  const latest = useRef(state);
  useEffect(() => { latest.current = state; }, [state]);
  useEffect(() => {
    const timer = window.setInterval(() => setMoment(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!session) return;
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(channelName(session));
    const send = () => channel.postMessage(frameFor(latest.current, Date.now()));
    send();
    channel.onmessage = event => { if (event.data === "demo-monitor-ready") send(); };
    const timer = window.setInterval(send, 400);
    return () => { window.clearInterval(timer); channel.close(); };
  }, [session]);
  function scan(code: string) {
    // Whitelist on reduceDemo; raw values are never sent to any server or display.
    dispatch({ type: "scan", code, lane, at: Date.now() });
  }
  function openMonitor() {
    if (typeof BroadcastChannel === "undefined") return;
    const key = session || crypto.randomUUID();
    setSession(key);
    const url = new URL(window.location.href);
    url.search = "";
    url.searchParams.set("monitor", key);
    window.open(url.toString(), "_blank", "noopener,noreferrer");
  }
  const visible = frameFor(state, moment || 0);
  return <div className="space-y-4">
    <p role="note" className="rounded-xl border-2 border-amber-400 bg-amber-950 p-3 font-bold text-amber-100">{t("warning")}</p>
    <div className="grid gap-3 md:grid-cols-2">
      {visible.lanes.map((result, i) => <ResultCard key={i} lane={i as Lane} result={result} />)}
    </div>
    <div className="card grid gap-3 sm:grid-cols-3">
      <label className="min-w-0"><span className="label">{t("clock")}</span><input type="time" className="input min-h-11" value={printTime(state.minutes)} onChange={event => {
        const [h,m] = event.target.value.split(":").map(Number);
        dispatch({ type: "time", minutes: h * 60 + m });
      }} /></label>
      <button type="button" className={state.open ? "btn-ghost min-h-14" : "btn-primary min-h-14"} aria-pressed={!state.open} onClick={() => dispatch({type:"open",value:!state.open})}>{t(state.open ? "stop" : "resume")}</button>
      <button type="button" className="btn-ghost min-h-14" aria-pressed={!state.online} onClick={() => dispatch({type:"online",value:!state.online})}>{t(state.online ? "disconnect" : "reconnect")}</button>
      <button type="button" className="btn-primary min-h-11 sm:col-span-2" onClick={openMonitor}>{t("monitor")}</button>
      <button type="button" className="btn-ghost min-h-11" onClick={() => dispatch({type:"reset"})}>{t("reset")}</button>
      <p className="text-sm sm:col-span-3">{t("monitorHelp")}</p>
    </div>
    <section className="card space-y-3">
      <div className="flex items-center justify-between gap-2"><h2 className="text-xl font-black">{t("scan")}</h2><span className="rounded-full bg-brand/15 px-3 py-1 text-sm font-bold">{t("acceptedCount",{count:Object.keys(state.used).length})}</span></div>
      <div className="grid grid-cols-2 gap-2" aria-label={t("selectLane")}>
        {([0,1] as const).map(i => <button key={i} type="button" aria-pressed={i===lane} className={i===lane ? "btn-primary min-h-11" : "btn-ghost min-h-11"} onClick={() => setLane(i)}>{t("lane",{number:i+1})}</button>)}
      </div>
      <DemoCamera key={lane} onScan={scan} />
      <p className="text-sm text-cream/80">{t("try")}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {tickets.map(ticket => <button key={ticket.id} type="button" className="btn-ghost min-h-11 text-left" onClick={() => scan(DEMO_PREFIX+ticket.id)}>{ticket.id==="VOID" ? t("canceled") : `${t(`tier.${ticket.tier}`)} · ${t(`age.${ticket.age}`)}`}</button>)}
        <button type="button" className="btn-ghost min-h-11" onClick={() => scan("invalid")}>{t("unknown")}</button>
      </div>
      <button type="button" className="btn-ghost min-h-11 w-full" aria-expanded={showTickets} onClick={() => setShowTickets(v=>!v)}>{t(showTickets?"hideTickets":"showTickets")}</button>
      {showTickets && <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {tickets.map(ticket => <figure key={ticket.id} className="rounded-xl bg-white p-2 text-center text-black"><img src={ticket.image} width={220} height={220} className="mx-auto h-auto max-w-full" alt={t("badge")} /><figcaption className="text-sm font-bold">{t("badge")} · {ticket.id==="VOID"?t("canceled"):t(`tier.${ticket.tier}`)+" · "+t(`age.${ticket.age}`)}</figcaption></figure>)}
      </div>}
    </section>
  </div>;
}

function DemoCamera({ onScan }: { onScan: (code:string)=>void }) {
  const t = useTranslations("SelfCheckIn");
  const [active,setActive] = useState(false);
  const [pending,setPending] = useState(false);
  const [error,setError] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream|null>(null);
  const generation = useRef(0);
  const callback = useRef(onScan);
  useEffect(()=>{callback.current=onScan},[onScan]);
  function stop() {
    generation.current++;
    stream.current?.getTracks().forEach(track=>track.stop());
    stream.current=null;
  }
  useEffect(()=>stop,[]);
  async function begin() {
    const run=++generation.current;
    setError(false);setPending(true);
    try {
      const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});
      if(generation.current!==run){media.getTracks().forEach(track=>track.stop());return;}
      stream.current=media;setActive(true);
    } catch { if(generation.current===run)setError(true); }
    finally {if(generation.current===run)setPending(false);}
  }
  useEffect(()=>{
    const v=video.current;
    if(!active||!v||!stream.current)return;
    const source=stream.current;
    v.srcObject=source;
    void v.play().catch(()=>undefined);
    const canvas=document.createElement("canvas");
    const context=canvas.getContext("2d",{willReadFrequently:true});
    const decoder=import("jsqr").then(m=>m.default).catch(()=>null);
    let last="", empty=0, busy=false, ended=false;
    const timer=window.setInterval(async()=>{
      if(ended||busy||!context||v.readyState<2||!v.videoWidth)return;
      busy=true;
      try{
        const read=await decoder;
        if(!read||ended)return;
        const scale=Math.min(1,800/v.videoWidth);
        canvas.width=Math.round(v.videoWidth*scale);canvas.height=Math.round(v.videoHeight*scale);
        context.drawImage(v,0,0,canvas.width,canvas.height);
        const frame=context.getImageData(0,0,canvas.width,canvas.height);
        const code=read(frame.data,frame.width,frame.height,{inversionAttempts:"attemptBoth"})?.data;
        if(!code){if(++empty>=3)last="";return;}
        empty=0;
        if(code===last)return;
        last=code;callback.current(code);
      }catch{/* bad frame has no effect */}finally{busy=false;}
    },250);
    return()=>{ended=true;window.clearInterval(timer);v.srcObject=null;source.getTracks().forEach(track=>track.stop());};
  },[active]);
  return <div className="grid gap-2">
    {active?<><video ref={video} className="max-h-64 w-full rounded-xl bg-black object-contain" autoPlay muted playsInline aria-label={t("camera")} /><button type="button" className="btn-ghost min-h-11" onClick={()=>{stop();setActive(false);}}>{t("cameraStop")}</button></>:<button type="button" className="btn-primary min-h-14" disabled={pending} onClick={()=>void begin()}>{t(pending?"cameraPending":"camera")}</button>}
    {error&&<p role="alert" className="text-sm">{t("cameraError")}</p>}
  </div>;
}

export function ScanPlaceMonitor({ session }: { session:string }) {
  const t=useTranslations("SelfCheckIn");
  const controls=useTranslations("EventPass");
  const stage=useRef<HTMLElement>(null);
  const [frame,setFrame]=useState<DisplayFrame|null>(null);
  useEffect(()=>{
    if(typeof BroadcastChannel==="undefined")return;
    const bus=new BroadcastChannel(channelName(session));
    let timeout:number|undefined;
    bus.onmessage=event=>{
      const data=event.data as DisplayFrame;
      if(data?.type!=="demo-frame"||!Array.isArray(data.lanes)||data.lanes.length!==2||data.lanes.some(result=>!result||!Object.hasOwn(color,result.status)))return;
      setFrame(data);
      window.clearTimeout(timeout);
      timeout=window.setTimeout(()=>setFrame(null),2500);
    };
    bus.postMessage("demo-monitor-ready");
    return()=>{window.clearTimeout(timeout);bus.close();};
  },[session]);
  const lanes=frame?.lanes??[{status:"offline"},{status:"offline"}] as const;
  return <section ref={stage} className="flex min-h-[65vh] flex-col justify-center gap-5 rounded-2xl border-4 border-[#4de1e7] bg-[#080f19] p-4 text-white sm:p-8">
    <header className="text-center"><p className="text-2xl font-black tracking-widest text-[#4de1e7]">TRACACON</p><h1 className="text-4xl font-black">{t("monitorTitle")}</h1><p className="mt-2 rounded-lg bg-amber-400 p-2 font-black text-black">{t("warning")}</p></header>
    <div className="grid gap-4 md:grid-cols-2">{lanes.map((result,i)=><ResultCard key={i} result={result} lane={i as Lane} large />)}</div>
    <StageDisplay getStage={()=>stage.current} copy={{find:controls("stageFindScreen"),current:controls("stageCurrentScreen"),hint:controls("stageScreenHint"),unsupported:controls("stageScreenUnsupported"),unavailable:controls("stageFullscreenUnavailable"),screen:controls("stageScreen"),main:controls("stageMainScreen"),exitHint:controls("stageExitHint")}}/>
  </section>;
}
