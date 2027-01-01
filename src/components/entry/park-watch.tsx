"use client";
import {useTranslations} from "next-intl";
import {Link} from "@/i18n/navigation";
import type {EntryState} from "@/lib/entry-state";
import {ParkStage,useParkScene,type ParkSetup} from "./park-stage";
import {useEntryState} from "./use-entry-state";

/** Public, read-only view. No monitor heartbeat, audio, private handoff code or opted-in guest figures. */
export function ParkWatch({setup,initial,statusUrl}:{setup:ParkSetup;initial:EntryState|null;statusUrl:string}){
 const t=useTranslations("Park");
 const live=useEntryState(initial,statusUrl,5000);
 const {scene,times}=useParkScene(setup,live);
 return <main className="tc-watch" data-testid="public-live-entry">
  <header className="tc-watch-header"><Link href={`/termine/${setup.eventId}`}>← {t("watchBack")}</Link><strong>{t("watchTitle")}</strong><span role="status">{t(live.offline?"watchOffline":"watchOnline")}</span></header>
  <div className="tc-watch-view">{scene&&<ParkStage eventId={setup.eventId} scene={scene} times={times} eventName={setup.eventName} dayLabel={setup.dayLabel} rehearsal={false}
    state={live.state} time={live.time} guestQr={null} party={0} publicView/>}</div>
  <footer className="tc-watch-footer"><p>{t("watchHint")}</p><Link className="btn-primary min-h-11" href={`/einlass/${setup.eventId}`}>{t("watchQueue")}</Link><Link className="btn-ghost min-h-11" href={`/einlass/${setup.eventId}?tageskasse=1`}>{t("watchDesk")}</Link></footer>
 </main>;
}
