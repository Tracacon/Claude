"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Link, usePathname } from "@/i18n/navigation";
import { entryApiUrl } from "@/lib/entry-state";
import { useEntryState } from "./use-entry-state";

const TRACK_KEY = "tracacon.entry.watch";
const TRACK_EVENT = "tracacon:entry-watch";
type Watch = { event: string; number: number; desk?: boolean };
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

export function rememberEntryNumber(event: string, number: number, desk: boolean) {
  try {
    localStorage.setItem(TRACK_KEY, JSON.stringify({ event, number, desk }));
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
  return <EntryCall key={`${watch.event}:${watch.desk === true}:${watch.number}`} {...watch} />;
}

function EntryCall({ event, number, desk = false }: Watch) {
  const t = useTranslations("Entry");
  const { state, offline, time } = useEntryState(null, entryApiUrl(event, desk), 6500);
  const dialog = useRef<HTMLDialogElement>(null);
  const notified = useRef(false);
  const ready = !!state?.hasQueue && state.calledThrough >= number && !state.closed && !offline && !time.stopped;
  const marker = `tracacon.entry.announced.${event}${desk ? ":desk" : ""}:${number}`;
  const revision = state?.revision;

  useEffect(() => {
    const sheet = dialog.current;
    if (!sheet) return;
    if (!ready) {
      if (sheet.open) sheet.close();
      return;
    }
    const request = new AbortController();
    let pending = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let retried = false;
    const show = async () => {
      if (document.hidden || notified.current || pending) return;
      try { if (localStorage.getItem(marker)) return; } catch { /* use in-memory marker */ }
      pending = true;
      try {
        const response = await fetch(entryApiUrl(event, desk, number), { cache: "no-store", signal: request.signal });
        if (!response.ok) throw Error();
        const { ready: stillReady } = await response.json() as { ready: boolean };
        if (request.signal.aborted) return;
        if (!stillReady) { if (sheet.open) sheet.close(); return; }
        if (!document.hidden && !notified.current && !sheet.open) {
          sheet.showModal();
          playChime();
        }
      } catch {
        // A short network interruption must not lose the call entirely.
        if (!request.signal.aborted && !retried) {
          retried = true;
          retry = setTimeout(() => { void show(); }, 2300);
        }
      }
      finally { pending = false; }
    };
    void show();
    document.addEventListener("visibilitychange", show);
    return () => { request.abort(); clearTimeout(retry); document.removeEventListener("visibilitychange", show); };
  }, [ready, marker, revision, desk, event, number]);

  function dismiss() {
    notified.current = true;
    try { localStorage.setItem(marker, "1"); } catch { /* use in-memory marker */ }
    dialog.current?.close();
  }

  return <dialog ref={dialog} className="tc-entry-alert" aria-labelledby="entry-alert-title" onCancel={(e) => { e.preventDefault(); dismiss(); }}>
    <p className="tc-entry-brand">TRACACON</p>
    <h2 id="entry-alert-title">{t("alertTitle", { number: `${desk ? "K" : "E"} ${number}` })}</h2>
    <p>{t(desk ? "deskAlertCopy" : "alertCopy")}</p>
    <div className="flex flex-wrap justify-center gap-2">
      <button type="button" className="btn-primary" onClick={dismiss}>{t("alertDismiss")}</button>
      <Link href={`/einlass/${event}${desk ? "?tageskasse=1" : ""}`} className="btn-ghost" onClick={dismiss}>{t(desk ? "deskGuest" : "guest")}</Link>
    </div>
  </dialog>;
}
