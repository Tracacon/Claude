"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Link, usePathname } from "@/i18n/navigation";
import { useEntryState } from "./use-entry-state";

const TRACK_KEY = "tracacon.entry.watch";
const TRACK_EVENT = "tracacon:entry-watch";
type Watch = { event: string; number: number };
let audio: AudioContext | undefined;

function subscribe(update: () => void) {
  window.addEventListener(TRACK_EVENT, update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener(TRACK_EVENT, update);
    window.removeEventListener("storage", update);
  };
}
function snapshot() {
  try { return localStorage.getItem(TRACK_KEY); } catch { return null; }
}
export function useEntryWatch(): Watch | null {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  try {
    const v = raw ? JSON.parse(raw) as Watch : null;
    return v && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v.event) && Number.isInteger(v.number)
      && v.number > 0 && v.number <= 999999999 ? v : null;
  } catch { return null; }
}

export function rememberEntryNumber(event: string, number: number) {
  try {
    localStorage.setItem(TRACK_KEY, JSON.stringify({ event, number }));
    window.dispatchEvent(new Event(TRACK_EVENT));
    return true;
  } catch { return false; }
}

function playChime() {
  if (!audio || audio.state !== "running") return;
  const { currentTime, destination } = audio;
  [523.25, 659.25, 783.99].forEach((frequency, index) => {
    const voice = audio!.createOscillator();
    const env = audio!.createGain();
    const t = currentTime + index * .15;
    voice.type = "sine";
    voice.frequency.value = frequency;
    env.gain.setValueAtTime(.001, t);
    env.gain.exponentialRampToValueAtTime(.065, t + .025);
    env.gain.exponentialRampToValueAtTime(.001, t + .25);
    voice.connect(env).connect(destination);
    voice.start(t);
    voice.stop(t + .26);
  });
}

export async function activateEntrySound() {
  try {
    audio ??= new AudioContext();
    await audio.resume();
    if (audio.state !== "running") return false;
    playChime();
    return true;
  } catch { return false; }
}

export function EntryAlerts() {
  const watch = useEntryWatch();
  const pathname = usePathname();
  const params = useSearchParams();
  if (!watch || pathname.startsWith("/team") || params?.get("bildschirm") === "1" || params?.get("probe") === "1") return null;
  return <EntryCall key={`${watch.event}:${watch.number}`} {...watch} />;
}

function EntryCall({ event, number }: Watch) {
  const t = useTranslations("Entry");
  const { state, offline, time } = useEntryState(null, `/api/einlass/${event}`, 6500);
  const dialog = useRef<HTMLDialogElement>(null);
  const notified = useRef(false);
  const ready = !!state?.hasQueue && state.calledThrough >= number && !state.closed && !offline && !time.stopped;
  const marker = `tracacon.entry.announced.${event}:${number}`;

  useEffect(() => {
    const sheet = dialog.current;
    if (!sheet) return;
    if (!ready) {
      if (sheet.open) sheet.close();
      return;
    }
    const show = () => {
      if (document.hidden || notified.current || sheet.open) return;
      try { if (localStorage.getItem(marker)) return; } catch { /* use in-memory marker */ }
      sheet.showModal();
      playChime();
    };
    show();
    document.addEventListener("visibilitychange", show);
    return () => document.removeEventListener("visibilitychange", show);
  }, [ready, marker]);

  function dismiss() {
    notified.current = true;
    try { localStorage.setItem(marker, "1"); } catch { /* use in-memory marker */ }
    dialog.current?.close();
  }

  return <dialog ref={dialog} className="tc-entry-alert" aria-labelledby="entry-alert-title" onCancel={(e) => { e.preventDefault(); dismiss(); }}>
    <p className="tc-entry-brand">TRACACON</p>
    <h2 id="entry-alert-title">{t("alertTitle", { number })}</h2>
    <p>{t("alertCopy")}</p>
    <div className="flex flex-wrap justify-center gap-2">
      <button type="button" className="btn-primary" onClick={dismiss}>{t("alertDismiss")}</button>
      <Link href={`/einlass/${event}`} className="btn-ghost" onClick={dismiss}>{t("guest")}</Link>
    </div>
  </dialog>;
}
