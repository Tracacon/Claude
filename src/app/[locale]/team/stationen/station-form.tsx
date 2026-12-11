"use client";

import { useActionState } from "react";
import { createStation, type StationFormState } from "@/lib/actions/stations";

type Labels = Record<
  "name" | "namePlaceholder" | "scans" | "stempel" | "abzeichen" | "abzeichenPlaceholder" | "golden" | "preis" |
  "preisPlaceholder" | "opens" | "closes" | "timesHint" | "create" | "pending" | "ok" | "error_name" | "error_times" |
  "error_golden" | "error_generic",
  string
>;

/** Team: Formular für eine neue Messe-Station */
export function StationForm({ labels: L }: { labels: Labels }) {
  const [state, action, pending] = useActionState<StationFormState, FormData>(createStation, {});
  return (
    <form action={action} className="grid gap-3">
      <label className="grid gap-1 text-sm font-semibold">
        {L.name}
        <input name="name" required maxLength={60} placeholder={L.namePlaceholder} className="input" />
      </label>
      <label className="grid gap-1 text-sm font-semibold">
        {L.scans}
        <input name="scans" type="number" min={0} max={500} defaultValue={0} className="input" />
      </label>
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input name="stempel" type="checkbox" className="size-5" /> {L.stempel}
      </label>
      <label className="grid gap-1 text-sm font-semibold">
        {L.abzeichen}
        <input name="abzeichen" maxLength={40} placeholder={L.abzeichenPlaceholder} className="input" />
      </label>
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input name="golden" type="checkbox" className="size-5" /> {L.golden}
      </label>
      <label className="grid gap-1 text-sm font-semibold">
        {L.preis}
        <input name="preis" maxLength={120} placeholder={L.preisPlaceholder} className="input" />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-semibold">
          {L.opens}
          <input name="opens" type="datetime-local" className="input" />
        </label>
        <label className="grid gap-1 text-sm font-semibold">
          {L.closes}
          <input name="closes" type="datetime-local" className="input" />
        </label>
      </div>
      <p className="text-xs text-cream/60">{L.timesHint}</p>
      <button className="btn-primary" disabled={pending}>{pending ? L.pending : L.create}</button>
      {state.ok && <p role="status" className="text-sm">{L.ok}</p>}
      {state.error && <p role="alert" className="error">{L[`error_${state.error}`]}</p>}
    </form>
  );
}
