"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { saveOwnMusic } from "@/lib/park-sound";
import { saveMonitorSettings, tellMonitors, type MonitorKind } from "@/lib/monitor-link";
import { useRemoteMonitor } from "./use-remote-monitor";
import { useMonitorRemote, useMonitorSettings } from "./use-monitor";

export type MonitorStatus = "on" | "none" | "other" | "offline";

/** Vorschau und Bedienung des Besuchermonitors im Team-Menü. */
export function MonitorPanel({ kind, eventId, rehearsal, url, preview, children, onStatus }: {
  kind: MonitorKind; eventId: string; rehearsal: boolean; url: string; preview: ReactNode; children?: ReactNode;
  onStatus?: (status: MonitorStatus) => void;
}) {
  const t = useTranslations("Monitor");
  const park = useTranslations("Park");
  const { info, refused, open, fullscreen } = useMonitorRemote(kind);
  const settings = useMonitorSettings();
  const remote=useRemoteMonitor(eventId,rehearsal,kind==="einlass"?"entry":"desk");
  const shared=remote.state&&!("error"in remote.state)?remote.state:null;
  const sound=shared?.sound??settings.sound;const [volumeDraft,setVolumeDraft]=useState<number|null>(null);
  const volume=volumeDraft??shared?.volume??settings.volume;
  const remoteConnected=shared?.connected===true;
  const [remoteError,setRemoteError]=useState<string|null>(null);
  async function change(action:"sound"|"volume",value:number){const r=await remote.change(action,value);if("error"in r&&r.error==="missing")saveMonitorSettings(action==="sound"?{sound:!!value}:{volume:value});setRemoteError("error"in r&&r.error!=="missing"?r.code??r.error:null);setVolumeDraft(null);}
  const [hint, setHint] = useState<"blocked" | "click" | "drag" | null>(null);
  const [seen, setSeen] = useState(0);
  const [screens, setScreens] = useState(0);
  const other = info !== null && (info.event !== eventId || info.probe !== rehearsal);
  const status = remoteConnected ? shared?.offline?"offline":"on" : !info ? "none" : other ? "other" : info.offline ? "offline" : "on";
  useEffect(() => { onStatus?.(status); }, [onStatus,status]);
  const needsClick = info && !info.full && (hint === "click" || refused > seen);

  async function start(chosen?: number) {
    setHint(null);
    const result = await open(url, chosen ?? settings.screens[kind]);
    setScreens(result.screens);
    setHint(!result.ok ? "blocked" : result.screens ? null : "drag");
  }
  async function music(file: File | null) {
    await saveOwnMusic(file);
    saveMonitorSettings({ music: Date.now(), musicName: file?.name ?? null });
  }

  return <section className="card space-y-3" aria-label={t("title")}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-bold">{t(kind === "kasse" ? "titleDesk" : "title")}</h2>
      <p role="status" data-testid="monitor-status" data-status={status} className={`inline-flex items-center gap-2 rounded-full border-2 px-3 py-1 text-sm font-bold ${status === "on" ? "border-ok bg-ok/15" : status === "none" ? "border-line" : "border-danger bg-danger/15"}`}>
        <span aria-hidden className={`size-2.5 rounded-full ${status === "on" ? "bg-ok" : status === "none" ? "bg-cream/40" : "bg-danger"}`} />
        {t(`status.${status}`)}
      </p>
    </div>
    {kind !== "einlass" && <div className="overflow-hidden rounded-xl border-2 border-ink" role="img" aria-label={t("preview")}><div inert>{preview}</div></div>}
    <div className="flex flex-wrap gap-2">
      {!info && !remoteConnected && <button type="button" className="btn-primary min-h-11 flex-1" onClick={() => void start()}>{t("open")}</button>}
      {other && <button type="button" className="btn-primary min-h-11 flex-1" onClick={() => tellMonitors({ type: "show", kind, url })}>{t(rehearsal ? "switchPractice" : "switchLive")}</button>}
      {info && !other && !info.full && <button type="button" className="btn-primary min-h-11 flex-1" onClick={() => { setSeen(refused); setHint(fullscreen() ? null : "click"); }}>{t("full")}</button>}
      {kind === "einlass" && <button type="button" className="btn-ghost min-h-11" aria-pressed={sound} onClick={() => void change("sound",sound?0:1)}>{park(sound ? "soundOff" : "soundOn")}</button>}
      {info && <button type="button" className="btn-ghost min-h-11" onClick={() => tellMonitors({ type: "close", kind })}>{t("close")}</button>}
    </div>
    {needsClick ? <p role="alert" className="text-sm font-bold text-danger">{t("clickFull")}</p>
      : info?.sound === "click" ? <p role="alert" className="text-sm font-bold text-danger">{t("clickSound")}</p>
      : hint === "blocked" ? <p role="alert" className="text-sm font-bold text-danger">{t("blocked")}</p>
      : hint === "drag" && info && !info.full ? <p className="text-sm">{t("drag")}</p>
      : status === "offline" ? <p role="alert" className="text-sm">{t("offlineHint")}</p>
      : !info&&!remoteConnected ? <p className="text-sm text-cream/75">{t("openHint")}</p> : null}
    {remoteConnected&&!info&&<p className="text-sm font-bold text-brand" data-testid="remote-connected">{t("remoteConnected")}</p>}
    {remoteError&&<p role="alert" className="text-danger">{t("remoteError")} ({remoteError})</p>}
    {kind === "einlass" && <div className="mx-auto w-full max-w-xl overflow-hidden rounded-xl border-2 border-ink" role="img" aria-label={t("preview")}><div inert>{preview}</div></div>}
    {children}
    {(kind === "einlass" || screens > 1) && <details>
      <summary className="min-h-11 cursor-pointer py-2 font-bold">{t(kind === "einlass" ? "more" : "screen")}</summary>
      <div className="flex flex-wrap items-center gap-3">
        {kind === "einlass" && <>
          <label className="flex min-h-11 items-center gap-2 font-semibold">{park("volume")}
            <input type="range" min={0} max={100} value={volume} onChange={(e)=>setVolumeDraft(Number(e.target.value))} onPointerUp={e=>void change("volume",Number(e.currentTarget.value))} onKeyUp={e=>void change("volume",Number(e.currentTarget.value))} onBlur={e=>{if(volumeDraft!==null)void change("volume",Number(e.currentTarget.value));}} /></label>
          <label className="btn-ghost min-h-11 cursor-pointer focus-within:outline-2">{park(settings.musicName ? "musicChange" : "musicChoose")}
            <input className="sr-only" type="file" accept="audio/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) void music(f); e.target.value = ""; }} /></label>
          {settings.musicName && <><span className="text-sm break-all">{settings.musicName}</span>
            <button type="button" className="btn-ghost min-h-11" onClick={() => void music(null)}>{park("musicReset")}</button></>}
          <p className="text-sm text-cream/75">{park("deviceHint")}</p>
        </>}
        {screens > 1 && <label className="w-full"><span className="label">{t("screen")}</span>
          <select className="input" value={settings.screens[kind] ?? (kind === "kasse" ? 1 : 0)} onChange={(e) => {
            const chosen = Number(e.target.value);
            saveMonitorSettings({ screens: { ...settings.screens, [kind]: chosen } });
            void start(chosen);
          }}>{Array.from({ length: screens }, (_, i) => <option key={i} value={i}>{t("screenNumber", { number: i + 2 })}</option>)}</select></label>}
      </div>
    </details>}
  </section>;
}
