"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { readWinnerStatus, winnerPollStart, type WinnerWindow, type WinnerCopy } from "@/lib/event-pass/winner-signal";
import { TEST_PASS_PATH, type PublicDraw } from "@/lib/event-pass/model";

const LAST_VIBRATION = "tc-messepass-winner-vibration";

type WinnerSignalProps = { locale: string; number: string; window: WinnerWindow; probe?: string; copy: WinnerCopy };

export function WinnerSignal(props: WinnerSignalProps) {
  // Neue Losnummer/Runde/Probe: unter keinen Umständen ein altes Signal anzeigen.
  const key = [props.locale, props.number, props.probe, props.window.startsAt, props.window.endsAt].join(":");
  return <WinnerSignalView key={key} {...props} />;
}

function WinnerSignalView({ locale, number, window, probe, copy }: WinnerSignalProps) {
  const [winner, setWinner] = useState<PublicDraw | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const last = useRef<string | null>(null);
  const { startsAt, endsAt } = window;
  const route = probe ? `/${locale}${TEST_PASS_PATH}/${probe}/buehne/status` : `/${locale}/messepass/buehne/status`;

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    let activeWinner = false;
    function plan() {
      clearTimeout(timer);
      if (stopped || document.visibilityState !== "visible") return;
      const delay = winnerPollStart({ startsAt, endsAt }, Boolean(probe));
      if (delay === null) {
        // Ein bestätigter Gewinn bleibt auch am Ende des lokalen Zeitfensters
        // sichtbar, bis der Server die Abholung/Neuziehung tatsächlich bestätigt.
        if (activeWinner) void refresh();
        return;
      }
      if (delay > 0) timer = setTimeout(plan, delay);
      else void refresh();
    }
    async function refresh() {
      const current = new AbortController();
      controller = current;
      const timeout = setTimeout(() => current.abort(), 4000);
      try {
        const response = await fetch(route, { cache: "no-store", signal: current.signal });
        if (!response.ok) throw new Error("stage unavailable");
        const match = readWinnerStatus(number, await response.json());
        if (!stopped && controller === current && match !== undefined) {
          activeWinner = match !== null;
          setWinner(previous => previous?.id === match?.id ? previous : match);
        }
      } catch {
        // Timeout, Funkloch und HTTP-Fehler sind keine bestätigte neue Ziehung.
        // Der letzte verifizierte Gewinn bleibt sichtbar, der nächste Poll folgt.
      } finally {
        clearTimeout(timeout);
        if (!stopped && controller === current && document.visibilityState === "visible")
          timer = setTimeout(plan, 3100 + Math.random() * 1100);
      }
    }
    function onVisibilityChange() {
      clearTimeout(timer);
      const old = controller;
      controller = undefined;
      old?.abort();
      plan();
    }
    plan();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      stopped = true;
      controller?.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [number, startsAt, endsAt, route, probe]);

  const drawId = winner?.id;
  useEffect(() => {
    if (!drawId || document.visibilityState !== "visible" || typeof navigator.vibrate !== "function" ||
        navigator.userActivation?.hasBeenActive === false || last.current === drawId) return;
    last.current = drawId;
    try {
      if (localStorage.getItem(LAST_VIBRATION) === drawId) return;
      localStorage.setItem(LAST_VIBRATION, drawId);
    } catch { /* Auch bei gesperrtem Speicher bleibt die Anzeige aktiv. */ }
    try { navigator.vibrate([110, 55, 180]); } catch { /* Vibration ist nicht überall erlaubt. */ }
  }, [drawId]);

  const visible = winner && dismissed !== winner.id;
  return <>
    <p role="status" className="sr-only">
      {visible ? `${copy.headline} ${copy.number} ${number}. ${winner.prize}. ${copy.next}` : ""}
    </p>
    {winner && !visible && <p className="mt-2 font-black">{copy.headline} {copy.next}</p>}
    {winner && visible && createPortal(
      <section key={winner.id} className="tc-winner-banner" data-winner-visual aria-label={copy.headline}>
        <span className="tc-winner-spark" aria-hidden="true">✦</span>
        <span className="tc-winner-spark" aria-hidden="true">✧</span>
        <span className="tc-winner-spark" aria-hidden="true">✦</span>
        <span className="tc-winner-spark" aria-hidden="true">✧</span>
        <p className="tc-winner-title">{copy.headline}</p>
        <p className="tc-winner-number" aria-label={`${copy.number} ${number}`}>{number}</p>
        <p className="tc-winner-prize">{winner.prize}</p>
        <p>{copy.next}</p>
        <button type="button" className="tc-winner-dismiss" onClick={() => setDismissed(winner.id)}>{copy.dismiss}</button>
      </section>,
      document.body,
    )}
  </>;
}
