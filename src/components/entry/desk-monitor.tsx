"use client";

import { useEffect, useRef, useState, type ComponentProps, type CSSProperties } from "react";
import { EntryDisplay } from "./entry-display";
import { MonitorPanel } from "./monitor-panel";

/** Tageskasse: Vorschau und Bedienung des Kassenmonitors */
export function DeskMonitor({ url, display }: { url: string; display: ComponentProps<typeof EntryDisplay> }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const watch = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / 1280));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return <MonitorPanel kind="kasse" eventId={display.eventId} rehearsal={display.rehearsal} url={url}
    preview={<div className="tc-mini" ref={box}><div style={{ transform: `scale(${scale})` } as CSSProperties}><EntryDisplay {...display} preview /></div></div>} />;
}
