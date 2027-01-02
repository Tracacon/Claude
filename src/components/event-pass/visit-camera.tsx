"use client";

import { useEffect, useRef, useState } from "react";
import { physicalQr } from "@/lib/event-pass/physical-model";

type Copy = { start: string; instruction: string; cancel: string; unavailable: string; pending: string; unknown: string };
export function VisitCamera({ locale, copy }: { locale: string; copy: Copy }) {
  const video = useRef<HTMLVideoElement>(null);
  const camera = useRef<MediaStream | null>(null);
  const attempt = useRef(0);
  const starting = useRef(false);
  const [active, setActive] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const [unknown, setUnknown] = useState(false);

  function stopCamera() {
    attempt.current++;
    camera.current?.getTracks().forEach(track => track.stop());
    camera.current = null;
    starting.current = false;
  }

  useEffect(() => stopCamera, []);
  async function enable() {
    if (starting.current) return;
    starting.current = true;
    const run = ++attempt.current;
    setError(false);
    setUnknown(false);
    setPending(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" } } });
      if (attempt.current !== run) { stream.getTracks().forEach(track => track.stop()); return; }
      camera.current = stream;
      setActive(true);
    } catch {
      if (attempt.current === run) setError(true);
    } finally {
      if (attempt.current === run) { setPending(false); starting.current = false; }
    }
  }

  useEffect(() => {
    const v = video.current;
    const stream = camera.current;
    if (!active || !v || !stream) return;
    v.srcObject = stream;
    void v.play().catch(() => undefined);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    let stopped = false, busy = false;
    const loader = import("jsqr").then(m => m.default).catch(() => null);
    const job = setInterval(async () => {
      if (stopped || busy || !ctx || v.readyState < 2 || !v.videoWidth) return;
      busy = true;
      try {
        const decoder = await loader;
        if (stopped || !decoder) return;
        const scale = Math.min(1, 640 / v.videoWidth);
        canvas.width = Math.round(v.videoWidth * scale);
        canvas.height = Math.round(v.videoHeight * scale);
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const qr = decoder(frame.data, frame.width, frame.height, { inversionAttempts: "attemptBoth" });
        const path = qr ? physicalQr(qr.data, window.location.host, locale) : null;
        if (path) { stopped = true; stopCamera(); window.location.assign(path); }
        else if (qr?.data) setUnknown(true);
      } catch {
        // Ein unlesbares Kamerabild darf den Scan nicht beenden.
      } finally { busy = false; }
    }, 500);
    return () => { stopped = true; clearInterval(job); v.srcObject = null; stopCamera(); };
  }, [active, locale]);

  return <section className="grid gap-3">
    {!active ? <button type="button" className="min-h-14 rounded-lg border-2 border-ink bg-btn px-6 text-lg font-black text-on-btn"
      onClick={() => void enable()} disabled={pending}>{pending ? copy.pending : copy.start}</button> :
      <div className="grid gap-2">
        <video ref={video} muted playsInline autoPlay className="max-h-80 w-full rounded-lg bg-black object-cover" aria-label={copy.start} />
        <p>{copy.instruction}</p>
        {unknown && <p role="status" className="font-bold">{copy.unknown}</p>}
        <button type="button" className="min-h-11 justify-self-start font-bold underline" onClick={() => { stopCamera(); setActive(false); }}>{copy.cancel}</button>
      </div>}
    {!active && <p>{copy.instruction}</p>}
    {error && <p role="status">{copy.unavailable}</p>}
  </section>;
}
