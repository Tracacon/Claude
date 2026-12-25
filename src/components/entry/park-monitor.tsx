"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { EntryState } from "@/lib/entry-state";
import { saveMonitorSettings } from "@/lib/monitor-link";
import { parkSounds, type ParkKind, type ParkScene } from "@/lib/park-monitor";
import { loadOwnMusic, ParkSound } from "@/lib/park-sound";
import { MonitorBar } from "./monitor-bar";
import { ParkStage, useParkScene, type ParkSetup } from "./park-stage";
import { useEntryState } from "./use-entry-state";
import { useMonitorHost, useMonitorSettings } from "./use-monitor";

/** Besuchermonitor am Eingang. Gesteuert wird er im Team-Menü, hier ist nichts zu bedienen. */
export function ParkMonitor({ setup, initial, statusUrl }: { setup: ParkSetup; initial: EntryState | null; statusUrl: string }) {
  const t = useTranslations("Park");
  const stage = useRef<HTMLDivElement>(null);
  const live = useEntryState(initial, statusUrl, 2300, true);
  const { scene, times, shift } = useParkScene(setup, live);
  const { sound: soundOn, volume, music } = useMonitorSettings();
  const { party, sound, retry } = useShow(scene, live.state?.calledThrough ?? 0, { soundOn, volume, music, shift });
  const { full, fullscreen } = useMonitorHost("einlass", () => stage.current, { event: setup.eventId, probe: setup.rehearsal, sound, offline: live.offline });
  useWakeLock();

  // Ein Klick auf den Monitor reicht für Vollbild und, falls im Menü eingeschaltet, für den Ton.
  return <div className="tc-park-page" onPointerDown={retry}>
    <div className="tc-park" ref={stage} onClick={() => { if (!full) void fullscreen(); }}>
      {scene && <ParkStage scene={scene} times={times} eventName={setup.eventName} dayLabel={setup.dayLabel} rehearsal={setup.rehearsal}
        state={live.state} time={live.time} guestQr={setup.guestQr} party={party} />}
    </div>
    <MonitorBar fullscreen={fullscreen}>
      <button type="button" className="tc-monitor-button" aria-pressed={soundOn} onClick={() => saveMonitorSettings({ sound: !soundOn })}>{t(soundOn ? "soundOff" : "soundOn")}</button>
    </MonitorBar>
  </div>;
}

/** Ton und Konfetti beim Wechsel der Bilder */
function useShow(scene: ParkScene | null, called: number, { soundOn, volume, music, shift }: { soundOn: boolean; volume: number; music: number; shift: number | null }) {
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
  useEffect(() => { latest.current = scene; });
  useEffect(() => {
    const now = latest.current;
    if (!now) return;
    const files = parkSounds(before.current, now);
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
  return { party, sound, retry };
}

/** Bildschirm wach halten, soweit das Gerät es erlaubt */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let running = true;
    async function hold() {
      if (document.hidden || !("wakeLock" in navigator)) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (running) lock = next; else void next.release();
      } catch { /* zum Beispiel im Energiesparmodus */ }
    }
    void hold();
    document.addEventListener("visibilitychange", hold);
    return () => { running = false; document.removeEventListener("visibilitychange", hold); void lock?.release().catch(() => {}); };
  }, []);
}
