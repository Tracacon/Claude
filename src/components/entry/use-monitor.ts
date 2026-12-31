"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { isMonitorUrl, MONITOR_FULLSCREEN, monitorChannel, monitorName, otherScreens, parseMonitorSettings, pickScreen, readMonitorSettings, tellMonitors, watchMonitorSettings, type MonitorInfo, type MonitorKind, type MonitorMessage } from "@/lib/monitor-link";

export function useMonitorSettings() {
  const raw = useSyncExternalStore(watchMonitorSettings, readMonitorSettings, () => null);
  return useMemo(() => parseMonitorSettings(raw), [raw]);
}

/** Gemeinsame Uhr für den zeitlich begrenzten, rein lokalen Kassenhinweis. */
export function useMonitorClock() {
  const [now,setNow]=useState(0);
  useEffect(()=>{const tick=()=>setNow(Date.now()); const start=setTimeout(tick,0);const timer=setInterval(tick,1000);return()=>{clearTimeout(start);clearInterval(timer);};},[]);
  return now;
}

/** Seite des Monitors: meldet sich beim Menü und nimmt Vollbild, Umschalten und Schließen entgegen. */
export function useMonitorHost(kind: MonitorKind, getStage: () => HTMLElement | null, status: Omit<MonitorInfo, "full">) {
  const [full, setFull] = useState(false);
  const { event, probe, sound, offline } = status;
  const info = useRef<MonitorInfo | null>(null);
  const stage = useRef(getStage);
  useEffect(() => { stage.current = getStage; });

  const fullscreen = useCallback(async () => {
    try { await stage.current()?.requestFullscreen({ navigationUI: "hide" }); return true; } catch { return false; }
  }, []);

  useEffect(() => {
    info.current = { event, probe, sound, offline, full };
    tellMonitors({ type: "here", kind, info: info.current });
  }, [kind, event, probe, sound, offline, full]);

  useEffect(() => {
    window.name = monitorName(kind);
    const channel = monitorChannel();
    if (channel) channel.onmessage = ({ data }: MessageEvent<MonitorMessage>) => {
      if (data.type === "times" || data.kind !== kind) return;
      if (data.type === "ask" && info.current) channel.postMessage({ type: "here", kind, info: info.current } satisfies MonitorMessage);
      if (data.type === "show" && isMonitorUrl(data.url)) window.location.assign(data.url);
      if (data.type === "close") window.close();
    };
    const onFull = () => setFull(!!document.fullscreenElement);
    const onMessage = async (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.data !== MONITOR_FULLSCREEN) return;
      if (!await fullscreen()) tellMonitors({ type: "refused", kind });
    };
    const bye = () => tellMonitors({ type: "bye", kind });
    document.addEventListener("fullscreenchange", onFull);
    window.addEventListener("message", onMessage);
    window.addEventListener("pagehide", bye);
    return () => {
      channel?.close();
      document.removeEventListener("fullscreenchange", onFull);
      window.removeEventListener("message", onMessage);
      window.removeEventListener("pagehide", bye);
    };
  }, [kind, fullscreen]);
  return { full, fullscreen };
}

const windows = new Map<MonitorKind, Window>();
const openedKey = (kind: MonitorKind) => `${monitorName(kind)}-offen`;

/** Seite des Menüs: sucht den Monitor, auch nach Seitenwechsel oder Neuladen. */
export function useMonitorRemote(kind: MonitorKind) {
  const [info, setInfo] = useState<MonitorInfo | null>(null);
  const [refused, setRefused] = useState(0);

  useEffect(() => {
    const channel = monitorChannel();
    if (!channel) return;
    let missed = 0;
    const ask = () => channel.postMessage({ type: "ask", kind } satisfies MonitorMessage);
    channel.onmessage = ({ data }: MessageEvent<MonitorMessage>) => {
      if (data.type === "times" || data.kind !== kind) return;
      if (data.type === "here") { missed = 0; setInfo(data.info); }
      if (data.type === "bye") { setInfo(null); ask(); }
      if (data.type === "refused") setRefused((n) => n + 1);
    };
    ask();
    const timer = setInterval(() => { if (++missed > 2) setInfo(null); ask(); }, 2000);
    return () => { clearInterval(timer); channel.close(); };
  }, [kind]);

  // Nach einem Neuladen des Menüs das offene Fenster über seinen Namen wiederfinden. Nur, wenn dieser Reiter es geöffnet hat.
  const connected = info !== null;
  useEffect(() => {
    if (!connected || (windows.get(kind) && !windows.get(kind)!.closed)) return;
    try {
      if (sessionStorage.getItem(openedKey(kind)) !== "1") return;
      const found = window.open("", monitorName(kind));
      if (!found) return;
      if (found.location.pathname === "blank") found.close(); else windows.set(kind, found);
    } catch { /* dann hilft ein Klick auf den Monitor */ }
  }, [connected, kind]);

  /** false, wenn der Browser das Fenster blockiert hat */
  const open = useCallback(async (url: string, chosen?: number) => {
    const screens = await otherScreens();
    const target = pickScreen(screens, kind, chosen);
    const place = target ? `left=${target.availLeft},top=${target.availTop},width=${target.availWidth},height=${target.availHeight}` : "width=1280,height=760";
    const opened = window.open(url, monitorName(kind), `popup,${place}`);
    if (opened) {
      windows.set(kind, opened);
      try { sessionStorage.setItem(openedKey(kind), "1"); } catch { /* nur fürs Wiederfinden nötig */ }
    }
    return { ok: !!opened, screens: screens.length };
  }, [kind]);

  /** Vollbild auf dem Monitor starten. Der Klick hier wird dafür an das Fenster weitergereicht, soweit der Browser das kann. */
  const fullscreen = useCallback(() => {
    const target = windows.get(kind);
    if (!target || target.closed) return false;
    target.postMessage(MONITOR_FULLSCREEN, { targetOrigin: window.location.origin, delegate: "fullscreen" } as WindowPostMessageOptions);
    return true;
  }, [kind]);

  return { info, refused, open, fullscreen };
}
