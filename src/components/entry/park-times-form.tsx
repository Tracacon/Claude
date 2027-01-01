"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { entryTimesSave } from "@/lib/actions/entry";
import { tellMonitors } from "@/lib/monitor-link";
import { hasLate16Event } from "@/lib/kasse";
import type { ParkTimes } from "@/lib/park-monitor";

/** Einlasszeiten festlegen, nach denen der Monitor am Eingang läuft. */
export function ParkTimesForm({ eventId, saved, suggestion, ready }: {
  eventId: string; saved: ParkTimes | null; suggestion: { early: string; regular: string; late: string; ends: string };
  ready: boolean;
}) {
  const t = useTranslations("Park");
  const extraPhase = hasLate16Event(eventId);
  const [value, setValue] = useState({ ...suggestion, ...saved, early: saved?.early ?? suggestion.early, late: saved?.late ?? suggestion.late, late16: saved?.late16 ?? "16:00" });
  const [early, setEarly] = useState(saved ? saved.early !== null : true);
  const [late, setLate] = useState(saved ? saved.late !== null : true);
  const [late16, setLate16] = useState(extraPhase && (saved ? saved.late16 != null : true));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const edit = (key: keyof typeof value) => (e: React.ChangeEvent<HTMLInputElement>) => { setValue({ ...value, [key]: e.target.value }); setMessage(null); };

  function save() {
    start(async () => {
      try {
        const result = await entryTimesSave({ event: eventId, early: early ? value.early : null, regular: value.regular, late: late ? value.late : null, ...(extraPhase ? { late16: late16 ? value.late16 : null } : {}), ends: value.ends });
        if ("error" in result) {
          setMessage({ ok: false, text: t.has(`errors.${result.error}`) ? t(`errors.${result.error}`) : t("errors.unavailable") });
          return;
        }
        tellMonitors({ type: "times", event: eventId });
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
          {extraPhase&&<label className="inline-flex min-h-11 items-center gap-2 font-semibold"><input type="checkbox" className="size-5" checked={late16} onChange={(e)=>{setLate16(e.target.checked);setMessage(null);}}/>{t("withLate16")}</label>}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2">
          {early && <label><span className="label">{t("fromEarly")}</span><input className="input" type="time" value={value.early} onChange={edit("early")} /></label>}
          <label><span className="label">{t("fromRegular")}</span><input className="input" type="time" value={value.regular} onChange={edit("regular")} /></label>
          {late && <label><span className="label">{t("fromLate")}</span><input className="input" type="time" value={value.late} onChange={edit("late")} /></label>}
          {extraPhase&&late16&&<label><span className="label">{t("fromLate16")}</span><input className="input" type="time" value={value.late16} onChange={edit("late16")}/></label>}
          <label><span className="label">{t("until")}</span><input className="input" type="time" value={value.ends} onChange={edit("ends")} /></label>
        </div>
        <button type="button" className="btn-primary min-h-11" disabled={pending} onClick={save}>{t("save")}</button>
        {message && <p role={message.ok ? "status" : "alert"} className={`font-semibold ${message.ok ? "text-ok" : "text-danger"}`}>{message.text}</p>}
      </>}
    </div>
  </details>;
}
