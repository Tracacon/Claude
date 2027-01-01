"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { EntryState } from "@/lib/entry-state";
import {EntryWaitPanel} from "./entry-wait-panel";
import { DeskWaitPanel } from "./desk-wait-panel";
import { EntryClock, EntryTrack, useStopTimer } from "./entry-timer";
import { useEntryState } from "./use-entry-state";
import { activateEntrySound, rememberEntryNumber, useEntryWatch } from "./entry-alert";

export function EntryDisplay({ initial, statusUrl, rehearsal, eventId, eventName, eventHref, desk, digitalWait=false, entryDigital=false, fromDesk=false, signedIn=false, pushAvailable=false }: {
  initial: EntryState | null; statusUrl: string; rehearsal: boolean;
  desk: boolean; eventId: string; eventName: string; eventHref: string; digitalWait?: boolean; entryDigital?:boolean; fromDesk?:boolean; signedIn?: boolean; pushAvailable?: boolean;
}) {
  const t = useTranslations("Entry");
  const park = useTranslations("Park");
  const wait = useTranslations("DeskWait");
  const { state, offline, time } = useEntryState(initial, statusUrl, desk && digitalWait ? 12000 : 6500);
  const watch = useEntryWatch();
  const [number, setNumber] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const input = number ?? (watch?.event === eventId && (watch.desk === true) === desk ? String(watch.number) : "");
  const own = /^\d{1,9}$/.test(input) && Number(input) > 0 ? Number(input) : null;
  const mode = offline ? "offline" : !state ? "notStarted" : state.closed ? "closed" : time.stopped ? "stop" : state.hasQueue && !state.calledThrough ? "byNumber" : "open";
  const moving = !!state && !offline && time.stopped && !time.manual;
  const { seconds, change, progress, hue } = useStopTimer(moving, time.seconds, state);
  const urgent = mode === "stop";
  const called = !!state && state.calledThrough > 0;
  let call: string | null = null;
  if (desk && state?.cashManaged && mode === "open") {
    call = state.cashCurrent ? t("deskSingleCall",{number:state.cashCurrent}) : t("waitCall");
  } else if ((mode === "open" || mode === "byNumber") && state?.hasQueue) {
    call = called ? t(desk ? "deskActiveCall" : "activeCall", { from: state.lastCallFrom, to: state.calledThrough }) : t("waitCall");
  }
  const guestHint = desk && state?.cashManaged && !offline && own
    ? (state.closed ? t("deskQueueWhileClosed") : own===state.cashCurrent ? t("deskYourTurn") : t("yourWait"))
    : !offline && state && !state.closed && own
    ? time.stopped ? t("waitPaused") : own <= state.calledThrough ? t(desk ? "deskYourTurn" : "yourTurn") : t("yourWait")
    : null;

  const LegacyNumber = desk && digitalWait ? "details" : "div";
  return <section className="tc-entry tc-entry-mobile card" data-mode={mode}>
    <p className="tc-entry-brand">TRACACON{rehearsal && ` · ${t("practiceBadge")}`}</p>
    <p className="tc-entry-event">{eventName}{desk && ` · ${t("desk")}`}</p>
    <h1 className="tc-entry-status" key={mode} aria-live="polite">{t(desk && (mode === "open" || mode === "byNumber" || mode === "stop") ? `deskMode.${mode}` : mode)}</h1>
    {mode === "stop" && !desk && state?.pauseReason && <p className="tc-entry-call">{park(`reason.${state.pauseReason}.sub`)}</p>}
    {mode === "stop" && time.manual && <p className="tc-entry-call">{t("holdGuest")}</p>}
    {moving && <>
      <p className="tc-entry-caption">{t("estimated")}</p>
      <EntryClock seconds={seconds} change={change} hue={hue} revision={state.revision} />
    </>}
    {!offline && !time.manual && state?.stopUntil && <EntryTrack progress={progress} finished={seconds === 0} />}
    {mode === "closed" && <p className="tc-entry-call">{t(desk ? (state?.cashManaged ? "deskQueueWhileClosed" : "deskClosedCopy") : "closedCopy")}</p>}
    {!desk && (mode==="open" || mode==="byNumber") && !!state?.paidCalling?.length &&
      <p className="tc-entry-call" aria-live="polite">{t("paidCalling",{numbers:state.paidCalling.join(", ")})}</p>}
    {call && <p className="tc-entry-call" key={state?.calledThrough} aria-live="polite">{call}</p>}
    {!offline && !time.stopped && called && state && !state.closed && <p className="tc-entry-caption">
      {!call && `${t("previousBatch", { from: state.lastCallFrom, to: state.calledThrough })} · `}
      {t("calledThrough", { number: state.calledThrough })}
    </p>}
    {offline && <p className="tc-entry-caption">{t("askTeam")}</p>}
    {desk && digitalWait && <DeskWaitPanel event={eventId} rehearsal={rehearsal} signedIn={signedIn} pushAvailable={pushAvailable} entryDigital={entryDigital} />}
    {!desk&&entryDigital&&<EntryWaitPanel event={eventId} rehearsal={rehearsal} signedIn={signedIn} pushAvailable={pushAvailable} source={fromDesk?'desk':'entry'}/> }
    {!offline && state && (!state.closed || desk && state.cashManaged) && (urgent || state.cashManaged || state.hasQueue || called) && <LegacyNumber className="space-y-2 text-center">
      {desk && digitalWait && <summary className="cursor-pointer font-bold text-sm">{wait("paperWatch")}</summary>}
      <label className="block"><span className="label">{t("myNumber")}</span>
        <input className="input mx-auto max-w-44 text-center" type="text" inputMode="numeric" maxLength={9}
          value={input} onChange={(e) => { setNumber(e.target.value.replace(/\D/g, "")); setMessage(""); }} />
      </label>
      {!rehearsal && <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-primary" disabled={own === null} onClick={() => {
          if (own !== null) setMessage(rememberEntryNumber(eventId, own, desk) ? t("watchSaved") : t("watchUnavailable"));
        }}>{t("watch")}</button>
        <button type="button" className="btn-ghost" onClick={async () => setMessage(await activateEntrySound() ? t("soundOn") : t("soundOff"))}>{t("sound")}</button>
      </div>}
      {message && <p role="status">{message}</p>}
      {guestHint && <p role="status" className="font-bold">{guestHint}</p>}
      <p className="text-sm">{t(desk ? "deskGuestHelp" : "guestHelp")}</p>
    </LegacyNumber>}
    {desk && !offline && state?.estimatedWaitMinutes != null && <p className="tc-entry-caption">{wait("estimatedMinutes",{minutes:state.estimatedWaitMinutes})}</p>}
    <Link className="btn-ghost inline-flex" href={eventHref}>{t("eventLink")}</Link>
  </section>;
}
