"use client";

/* eslint-disable @next/next/no-img-element -- lokale Zeichnung in fester Größe */
import { useEffect, useRef, useState } from "react";
import type { Friend } from "@/lib/park-friends";
import { startParkScene, type ParkRoom } from "@/lib/park-scene";

/**
 * Das Axolotl von Zebi Art mit seinen Freunden. Die Szene liegt hinter allen Texten.
 * Ohne WebGL oder bei „Bewegung reduzieren“ steht die Originalzeichnung still an derselben Stelle.
 */
export function ParkFriends({ eventId, publicView=false }: { eventId: string; publicView?:boolean }) {
  const guestFigures = useGuestFigures(eventId,!publicView);
  const canvas = useRef<HTMLCanvasElement>(null);
  const figure = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);
  const [round, setRound] = useState(0);
  useEffect(() => {
    const el = canvas.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const room = (): ParkRoom | null => {
      const stage = el.getBoundingClientRect(), box = figure.current?.getBoundingClientRect();
      if (!box || !stage.width) return null;
      const unit = 100 / stage.width, qr = el.parentElement?.querySelector(".tc-park-qr")?.getBoundingClientRect();
      const x = (box.left - stage.left) * unit;
      return { figure: { x, y: (box.top - stage.top) * unit, w: box.width * unit, h: box.height * unit }, lane: x - 6.5,
        qr: qr && { x: (qr.left + qr.width / 2 - stage.left) * unit, top: (qr.top - stage.top) * unit } };
    };
    const stop = startParkScene({ canvas: el, room, guestFigures: () => guestFigures.current, onReady: () => setLive(true),
      // Grafikspeicher verloren (Ruhezustand, Treiber): Zeichnung stehen lassen und neu beginnen
      onLost: () => { setLive(false); retry = setTimeout(() => setRound((n) => n + 1), 2000); } });
    return () => { clearTimeout(retry); stop(); };
  }, [round, guestFigures]);
  return <>
    <canvas key={round} ref={canvas} className="tc-park-scene" aria-hidden="true" />
    <div ref={figure} className="tc-park-figure"><img src="/park/axolotl.webp" alt="" data-on={!live} /></div>
  </>;
}

/** Freigegebene Figuren der Gäste; bei Verbindungsfehlern sofort ausblenden. */
function useGuestFigures(eventId: string,enabled:boolean) {
  const figures = useRef<Friend[]>([]);
  useEffect(() => {
    if(!enabled)return;
    let stopped = false;
    async function load() {
      try {
        const response = await fetch(`/api/einlass/${eventId}/figuren`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
        const list: unknown = response.ok ? await response.json() : null;
        if (stopped) return;
        if (!Array.isArray(list)) { figures.current = []; return; }
        figures.current = (list as { id: string; name: string }[]).map((f) => ({ name: f.name, src: `/api/einlass/${eventId}/figuren/${f.id}`, guest: true }));
      } catch { if (!stopped) figures.current = []; }
    }
    void load();
    const timer = setInterval(load, 15_000);
    return () => { stopped = true; clearInterval(timer); figures.current = []; };
  }, [eventId,enabled]);
  return figures;
}
