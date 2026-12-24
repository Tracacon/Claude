"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { entryTimesSave } from "@/lib/actions/entry";
import type { ParkTimes } from "@/lib/park-monitor";

/** Einlasszeiten festlegen und den Freizeitpark-Monitor öffnen. */
export function ParkTimesForm({ eventId, saved, suggestion, ready, screenUrl, tryUrl }: {
  eventId: string; saved: ParkTimes | null; suggestion: { early: string; regular: string; late: string; ends: string };
  ready: boolean; screenUrl: string; tryUrl: string;
}) {
  const t = useTranslations("Park");
  const [stored, setStored] = useState(saved);
  const [value, setValue] = useState({ ...suggestion, ...saved, early: saved?.early ?? suggestion.early, late: saved?.late ?? suggestion.late });
  const [early, setEarly] = useState(saved ? saved.early !== null : true);
  const [late, setLate] = useState(saved ? saved.late !== null : true);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const edit = (key: keyof typeof value) => (e: React.ChangeEvent<HTMLInputElement>) => { setValue({ ...value, [key]: e.target.value }); setMessage(null); };

  function save() {
    start(async () => {
      try {
        const result = await entryTimesSave({ event: eventId, early: early ? value.early : null, regular: value.regular, late: late ? value.late : null, ends: value.ends });
        if ("error" in result) {
          setMessage({ ok: false, text: t.has(`errors.${result.error}`) ? t(`errors.${result.error}`) : t("errors.unavailable") });
          return;
        }
        setStored(result.times);
        setMessage({ ok: true, text: t("saved") });
      } catch {
        setMessage({ ok: false, text: t("errors.unavailable") });
      }
    });
  }

  return <details className="card">
    <summary className="min-h-11 cursor-pointer py-2 text-xl font-bold">{t("setup")}</summary>
    <div className="space-y-3 pt-2">
      <p className="text-sm text-cream/85">{t("setupHelp")}</p>
      {!ready ? <p role="alert" className="font-semibold text-danger">{t("errors.missing")}</p> : <>
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          <label className="inline-flex min-h-11 items-center gap-2 font-semibold"><input type="checkbox" className="size-5" checked={early} onChange={(e) => { setEarly(e.target.checked); setMessage(null); }} />{t("withEarly")}</label>
          <label className="inline-flex min-h-11 items-center gap-2 font-semibold"><input type="checkbox" className="size-5" checked={late} onChange={(e) => { setLate(e.target.checked); setMessage(null); }} />{t("withLate")}</label>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {early && <label><span className="label">{t("fromEarly")}</span><input className="input" type="time" value={value.early} onChange={edit("early")} /></label>}
          <label><span className="label">{t("fromRegular")}</span><input className="input" type="time" value={value.regular} onChange={edit("regular")} /></label>
          {late && <label><span className="label">{t("fromLate")}</span><input className="input" type="time" value={value.late} onChange={edit("late")} /></label>}
          <label><span className="label">{t("until")}</span><input className="input" type="time" value={value.ends} onChange={edit("ends")} /></label>
        </div>
        <button type="button" className="btn-primary min-h-11" disabled={pending} onClick={save}>{t("save")}</button>
        {message && <p role={message.ok ? "status" : "alert"} className={`font-semibold ${message.ok ? "text-ok" : "text-danger"}`}>{message.text}</p>}
        {stored ? <div className="flex flex-wrap gap-2">
          <a className="btn-ghost min-h-11" href={screenUrl} target="_blank" rel="noopener noreferrer">{t("openScreen")}</a>
          <a className="btn-ghost min-h-11" href={tryUrl} target="_blank" rel="noopener noreferrer">{t("openTry")}</a>
        </div> : <p className="text-sm text-cream/75">{t("saveFirst")}</p>}
      </>}
    </div>
  </details>;
}
