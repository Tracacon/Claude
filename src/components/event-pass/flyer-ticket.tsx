"use client";

import { useRef, useState, type FormEvent } from "react";
import { registerFlyer } from "@/lib/event-pass/flyer-actions";
import { WinnerSignal } from "./winner-signal";
import type { WinnerCopy } from "@/lib/event-pass/winner-signal";
import type { Bucket } from "@/lib/event-pass/model";
import type { FlyerResult } from "@/lib/event-pass/flyer-model";

type Copy = { join: string; pending: string; closed: string; unavailable: string;
  saved: string; number: string; draw: string; pickup: string; explore: string; early: string; late: string };

export function FlyerTicket({ locale, probe, initialized, copy, winnerCopy, endsAtByRound }: {
  locale: string; probe?: string; initialized: boolean; copy: Copy; winnerCopy: WinnerCopy; endsAtByRound: Partial<Record<Bucket, string>>;
}) {
  const [result, setResult] = useState<FlyerResult>({ status: "idle" });
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    let sound: AudioContext | undefined;
    try {
      sound = new AudioContext();
      void sound.resume().catch(() => undefined);
    } catch { /* Stumme Anmeldung funktioniert genauso. */ }

    async function save(): Promise<FlyerResult> {
      // Erst das Cookie bestätigen, dann genau einen Anmelde-POST senden.
      if (!initialized) {
        const query = probe ? `?probe=${encodeURIComponent(probe)}` : "";
        const prepared = await fetch(`/${locale}/messepass/start${query}`, { cache: "no-store" });
        if (!prepared.ok) return { status: "unavailable" };
      }
      return registerFlyer(probe);
    }

    try {
      // Verhindert zwei überlappende Erstregistrierungen in Tabs desselben Browsers.
      const receipt = navigator.locks
        ? await navigator.locks.request("tracacon-messepass", save)
        : await save();
      setResult(receipt);
      if (receipt.status === "saved" && sound?.state === "running") {
        chime(sound);
        const context = sound;
        sound = undefined;
        setTimeout(() => { void context.close().catch(() => undefined); }, 650);
      }
    } catch {
      setResult({ status: "unavailable" });
    } finally {
      if (sound && sound.state !== "closed") void sound.close().catch(() => undefined);
      busy.current = false;
      setPending(false);
    }
  }

  if (result.status === "saved") {
    const endsAt = endsAtByRound[result.bucket];
    const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin", hourCycle: "h23" });
    return <div role="status" className="motion-safe:animate-[pulse_.42s_ease-out_1] rounded-xl border-2 border-ink bg-brand p-4 text-on-brand">
      <p className="text-xl font-black"><span aria-hidden>✓ </span>{copy.saved}</p>
      <p className="mt-1 font-bold">{copy.number}</p>
      <p className="font-display text-5xl font-extrabold tracking-wider">{result.number}</p>
      <p className="font-bold">{copy[result.bucket]}{!probe && ` · ${copy.draw} ${time.format(new Date(result.startsAt))}`}</p>
      <p className="mt-2">{copy.pickup}</p>
      {endsAt && <WinnerSignal locale={locale} probe={probe} number={result.number}
        window={{ startsAt: result.startsAt, endsAt }} copy={winnerCopy} />}
      <a href="#entdecken" className="inline-flex min-h-11 items-center font-black underline">{copy.explore}</a>
    </div>;
  }

  return <form onSubmit={submit} className="grid gap-3">
    <button disabled={pending} className="min-h-14 rounded-lg border-2 border-ink bg-btn px-6 text-lg font-black text-on-btn disabled:opacity-60">
      {pending ? copy.pending : copy.join}
    </button>
    {result.status !== "idle" && <p role="status">{copy[result.status]}</p>}
  </form>;
}

function chime(context: AudioContext) {
  const start = context.currentTime;
  [523.25, 659.25, 783.99].forEach((frequency, index) => {
    const osc = context.createOscillator();
    const gain = context.createGain();
    const t = start + index * .075;
    osc.type = "triangle";
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(.001, t);
    gain.gain.exponentialRampToValueAtTime(.08, t + .025);
    gain.gain.exponentialRampToValueAtTime(.001, t + .22);
    osc.connect(gain); gain.connect(context.destination);
    osc.start(t); osc.stop(t + .23);
  });
}
