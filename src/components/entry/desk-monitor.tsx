"use client";

import { useTranslations } from "next-intl";
import { activeDeskNotice, saveMonitorSettings } from "@/lib/monitor-link";
import { useMonitorSettings, useMonitorClock } from "./use-monitor";
import { useDeskDisplay } from "./use-desk-display";
import { publishDeskDisplay } from "@/lib/desk-handoff-display";
import type { EntryState } from "@/lib/entry-state";
import { DeskStage, type DeskSetup } from "./desk-stage";
import { MonitorPanel } from "./monitor-panel";
import { useEntryState } from "./use-entry-state";

/** Tageskasse: Vorschau und Bedienung des Kassenmonitors */
export function DeskMonitor({ url, setup, initial, statusUrl }: { url: string; setup: DeskSetup; initial: EntryState | null; statusUrl: string }) {
  const live = useEntryState(initial, statusUrl);
  const t = useTranslations("DeskScreen");
  const settings = useMonitorSettings();
  const now=useMonitorClock();
  const handoff=useDeskDisplay(setup.eventId,setup.rehearsal);
  const selected = activeDeskNotice(settings, setup.eventId, setup.rehearsal, now);
  return <MonitorPanel kind="kasse" eventId={setup.eventId} rehearsal={setup.rehearsal} url={url}
    preview={<div className="tc-park-preview"><DeskStage setup={setup} live={live} queueNotice={selected} now={now} handoff={handoff} /></div>}>
    <div className="space-y-2"><p className="text-sm font-bold">{t("noticeLabel")}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("noticeLabel")}>
        <button type="button" className={selected ? "btn-ghost min-h-11" : "btn-primary min-h-11"} aria-pressed={!selected}
          onClick={()=>{saveMonitorSettings({deskNotice:null});publishDeskDisplay(setup.eventId,setup.rehearsal,null)}}>{t("noticeClosed")}</button>
        <button type="button" className={selected ? "btn-primary min-h-11" : "btn-ghost min-h-11"} aria-pressed={selected}
          onClick={()=>saveMonitorSettings({deskNotice:{event:setup.eventId,probe:setup.rehearsal,at:now || Date.now()}})}>{t("noticeQueue")}</button>
      </div><p className="text-xs">{t("noticeHint")}</p>
    </div>
  </MonitorPanel>;
}
