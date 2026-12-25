"use client";

import { useCallback, useEffect, useState } from "react";
import { entryTime, type EntryState } from "@/lib/entry-state";

/** always: Monitore fragen auch verdeckt weiter im vollen Takt nach. */
export function useEntryState(initial: EntryState | null, statusUrl: string, frequency = 3000, always = false) {
  const [snapshot, setSnapshot] = useState({ state: initial, offset: 0 });
  const [clock, setClock] = useState(() => Date.now());
  const [offline, setOffline] = useState(true);

  const accept = useCallback((state: EntryState | null) => {
    const received = Date.now();
    const srv = state ? Date.parse(state.serverNow) : received;
    setSnapshot(prev => {
      if (state && prev.state && srv < Date.parse(prev.state.serverNow)) return prev;
      return { state, offset: srv - received };
    });
    setClock(received);
    setOffline(false);
  }, []);

  useEffect(() => {
    let running = true;
    let pollTimer: ReturnType<typeof setTimeout>;
    let controller: AbortController | undefined;
    async function poll() {
      const current = new AbortController();
      controller = current;
      const expire = setTimeout(() => current.abort(), 4500);
      try {
        const response = await fetch(statusUrl, { cache: "no-store", signal: current.signal });
        if (!response.ok) throw Error();
        const data = await response.json() as { state: EntryState | null };
        if (running) accept(data.state);
      } catch {
        if (running) setOffline(true);
      } finally {
        clearTimeout(expire);
        if (running) pollTimer = setTimeout(poll, document.hidden && !always ? 16000 : frequency);
      }
    }
    const timer = setInterval(() => setClock(Date.now()), 250);
    void poll();
    return () => { running = false; controller?.abort(); clearTimeout(pollTimer); clearInterval(timer); };
  }, [statusUrl, frequency, always, accept]);

  const time = entryTime(snapshot.state, clock + snapshot.offset);
  const end = snapshot.state?.stopUntil;
  // Bei 00:00 einen frisch bestätigten Zeitstand abwarten: Ein Gerät könnte kurz vor Ablauf verlängert haben.
  const unconfirmed = !!end && !!snapshot.state && Date.parse(snapshot.state.confirmedAt ?? snapshot.state.serverNow) < Date.parse(end);
  return { state: snapshot.state, offline, time: { ...time, stopped: time.stopped || unconfirmed }, accept };
}
