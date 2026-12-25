"use client";

import type { EntryState } from "@/lib/entry-state";
import { DeskStage, type DeskSetup } from "./desk-stage";
import { MonitorPanel } from "./monitor-panel";
import { useEntryState } from "./use-entry-state";

/** Tageskasse: Vorschau und Bedienung des Kassenmonitors */
export function DeskMonitor({ url, setup, initial, statusUrl }: { url: string; setup: DeskSetup; initial: EntryState | null; statusUrl: string }) {
  const live = useEntryState(initial, statusUrl);
  return <MonitorPanel kind="kasse" eventId={setup.eventId} rehearsal={setup.rehearsal} url={url}
    preview={<div className="tc-park-preview"><DeskStage setup={setup} live={live} /></div>} />;
}
