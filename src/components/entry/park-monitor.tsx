"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useTranslations } from "next-intl";
import type { EntryState } from "@/lib/entry-state";
import { useRemoteMonitor } from "./use-remote-monitor";
import { saveMonitorSettings } from "@/lib/monitor-link";
import { parkSounds, type ParkKind, type ParkScene } from "@/lib/park-monitor";
import { loadOwnMusic, ParkSound } from "@/lib/park-sound";
import { MonitorBar } from "./monitor-bar";
import { ParkStage, useParkScene, useWakeLock, type ParkSetup } from "./park-stage";
import { useEntryState } from "./use-entry-state";
import { useDeskDisplay } from "./use-desk-display";
import { useMonitorHost, useMonitorSettings } from "./use-monitor";

/** Besuchermonitor am Eingang. Gesteuert wird er im Team-Menü, hier ist nichts zu bedienen. */
export function ParkMonitor({ setup, initial, statusUrl, deskUrl }: { setup: ParkSetup; initial: EntryState | null; statusUrl: string; deskUrl: string }) {
  const t = useTranslations("Park");
  const stage = useRef<HTMLDivElement>(null);
  const live = useEntryState(initial, statusUrl, 2300, true);
  const { scene, times, shift } = useParkScene(setup, live);
  const local=useMonitorSettings();
  const remote=useRemoteMonitor(setup.eventId,setup.rehearsal,"entry",{full:false,offline:live.offline,sound:local.sound,volume:local.volume});
  const shared=remote.state&&!("error"in remote.state)?remote.state:null;
  const handoff=useDeskDisplay(setup.eventId,setup.rehearsal,"entry",remote.state);
  const soundOn=shared?.sound??local.sound,volume=shared?.volume??local.volume,music=local.music;
  const { party, sound, retry, player } = useShow(scene, live.state?.calledThrough ?? 0, { soundOn, volume, music, shift }, live.state?.pauseReason ?? null);
  const desk = useDeskNotice(deskUrl, scene?.kind === "countdown", player);
  const { full, fullscreen } = useMonitorHost("einlass", () => stage.current, { event: setup.eventId, probe: setup.rehearsal, sound, offline: live.offline });
  useWakeLock();

  // Ein Klick auf den Monitor reicht für Vollbild und, falls im Menü eingeschaltet, für den Ton.
  return <div className="tc-park-page" onPointerDown={retry}>
    <div className="tc-park" ref={stage} onClick={() => { if (!full) void fullscreen(); }}>
      {scene && <ParkStage eventId={setup.eventId} scene={scene} times={times} eventName={setup.eventName} dayLabel={setup.dayLabel} rehearsal={setup.rehearsal}
        state={live.state} time={live.time} guestQr={live.state?.entryDigitalWait?null:setup.guestQr} handoff={live.offline?null:handoff} watchQr={setup.watchQr} party={party} desk={desk} />}
    </div>
    <MonitorBar fullscreen={fullscreen}>{remote.state&&"error"in remote.state&&remote.state.error==="forbidden"&&<RemoteLogin/>}
      <button type="button" className="tc-monitor-button" aria-pressed={soundOn} onClick={() => {void remote.change("sound",soundOn?0:1).then(r=>{if("error"in r)saveMonitorSettings({sound:!soundOn});});}}>{t(soundOn ? "soundOff" : "soundOn")}</button>
    </MonitorBar>
  </div>;
}

function RemoteLogin(){const t=useTranslations("Monitor");return <span>{t("remoteLogin")}</span>;}

/** Ton und Konfetti beim Wechsel der Bilder */
function useShow(scene: ParkScene | null, called: number, { soundOn, volume, music, shift }: { soundOn: boolean; volume: number; music: number; shift: number | null }, reason: string | null = null) {
  const player = useRef<ParkSound | null>(null);
  const ready = useRef<Promise<void>>(Promise.resolve());
  const before = useRef<ParkScene | null>(null);
  const [party, setParty] = useState(0);
  const [sound, setSound] = useState<"off" | "on" | "click">("off");

  useEffect(() => {
    const created = new ParkSound();
    player.current = created;
    return () => { created.dispose(); if (player.current === created) player.current = null; };
  }, []);
  useEffect(() => {
    const target = player.current;
    ready.current = loadOwnMusic().then((file) => { if (target && target === player.current && (file || music)) target.music(file); });
  }, [music]);
  useEffect(() => { if (player.current) player.current.volume = volume / 100; }, [volume]);

  const start = useCallback(async () => {
    const target = player.current;
    if (!target) return;
    const ok = await target.start();
    if (target === player.current) setSound(ok ? "on" : "click");
  }, []);
  useEffect(() => {
    let running = true;
    if (soundOn) void ready.current.then(() => { if (running) void start(); });
    else void Promise.resolve().then(() => { if (running) { player.current?.stop(); setSound("off"); } });
    return () => { running = false; };
  }, [soundOn, start]);
  const retry = useCallback(() => { if (soundOn && sound === "click") void start(); }, [soundOn, sound, start]);

  // Probe: beim Verstellen der Uhr die laufende Ansage abbrechen
  useEffect(() => { player.current?.say([]); }, [shift]);

  const kind: ParkKind | undefined = scene?.kind;
  const phase = scene?.phase;
  const left = kind === "countdown" ? scene!.left : 0;
  const latest = useRef(scene);
  const latestReason = useRef(reason);
  useEffect(() => { latest.current = scene; latestReason.current = reason; });
  useEffect(() => {
    const now = latest.current;
    if (!now) return;
    // Die Pausen-Ansage spricht von der vollen Halle. Bei einem anderen Grund bleibt es beim Bild.
    const files = parkSounds(before.current, now).filter((f) => f !== "pause" || !latestReason.current || latestReason.current === "full");
    before.current = now;
    if (player.current) {
      player.current.quiet = now.kind === "countdown";
      if (files.length) player.current.say(files);
    }
    if (!files.includes("fanfare") || now.kind !== "open") return;
    const timer = setTimeout(() => setParty((n) => n + 1), 0);
    return () => clearTimeout(timer);
  }, [kind, phase]);
  useEffect(() => { if (left) player.current?.beep(left); }, [left]);
  // Neue Nummern aufgerufen: kurzer Zweiklang, aber nicht beim ersten Laden
  const lastCall = useRef(called);
  useEffect(() => {
    if (called > lastCall.current) player.current?.gong();
    lastCall.current = called;
  }, [called]);
  return { party, sound, retry, player };
}

/** So lange steht die Meldung der Tageskasse auf dem Monitor */
const NOTICE = 25_000;

/** Tageskasse öffnet oder schließt: Durchsage und Meldung. Nicht beim Einschalten und erst nach dem Countdown. */
function useDeskNotice(url: string, counting: boolean, player: RefObject<ParkSound | null>) {
  const { state, offline } = useEntryState(null, url, 3000, true);
  const now = offline ? null : state && !state.closed ? "open" as const : "closed" as const;
  const before = useRef<typeof now>(null);
  const [notice, setNotice] = useState<{ kind: "open" | "closed"; id: number } | null>(null);
  useEffect(() => {
    if (!now || counting) return;
    const last = before.current;
    before.current = now;
    if (!last || last === now) return;
    player.current?.add(now === "open" ? "kasse-auf" : "kasse-zu");
    const timer = setTimeout(() => setNotice((n) => ({ kind: now, id: (n?.id ?? 0) + 1 })), 0);
    return () => clearTimeout(timer);
  }, [now, counting, player]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE);
    return () => clearTimeout(timer);
  }, [notice]);
  return counting ? null : notice?.kind ?? null;
}
