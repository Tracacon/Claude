"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { activeDeskNotice, saveMonitorSettings } from "@/lib/monitor-link";
import { useMonitorSettings, useMonitorClock } from "./use-monitor";
import { useRemoteMonitor } from "./use-remote-monitor";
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
  const remote=useRemoteMonitor(setup.eventId,setup.rehearsal,"desk");
  const [failed,setFailed]=useState<string|null>(null);
  const handoff=useDeskDisplay(setup.eventId,setup.rehearsal,"desk",remote.state);
  const selected=remote.state&&!("error"in remote.state)?remote.state.notice:remote.state&&"error"in remote.state&&remote.state.error==="missing"?activeDeskNotice(settings,setup.eventId,setup.rehearsal,now):false;
  async function notice(on:boolean){const r=await remote.change("notice",on?1:0);if("error"in r&&r.error==="missing"){saveMonitorSettings({deskNotice:on?{event:setup.eventId,probe:setup.rehearsal,at:now||Date.now()}:null});if(!on)publishDeskDisplay(setup.eventId,setup.rehearsal,null);}setFailed("error"in r&&r.error!=="missing"?r.code??r.error:null);}
  return <MonitorPanel kind="kasse" eventId={setup.eventId} rehearsal={setup.rehearsal} url={url}
    preview={<div className="tc-park-preview"><DeskStage setup={setup} live={live} queueNotice={selected} now={now} handoff={handoff} /></div>}>
    <div className="space-y-2"><p className="text-sm font-bold">{t("noticeLabel")}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("noticeLabel")}>
        <button type="button" className={selected ? "btn-ghost min-h-11" : "btn-primary min-h-11"} aria-pressed={!selected}
          onClick={()=>void notice(false)}>{t("noticeClosed")}</button>
        <button type="button" className={selected ? "btn-primary min-h-11" : "btn-ghost min-h-11"} aria-pressed={selected}
          disabled={!setup.digitalWait||live.offline||!!live.state&&!live.state.closed} onClick={()=>void notice(true)}>{t("noticeQueue")}</button>
      </div><p className="text-xs">{t("noticeHint")}</p>{failed&&<p role="alert" className="text-danger">{t("remoteError")} ({failed})</p>}
    </div>
  </MonitorPanel>;
}
