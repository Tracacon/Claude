"use client";

import { useActionState } from "react";
import { linkVisitEvent } from "@/lib/event-pass/physical-admin";

export function VisitLinkForm({ initial, options, copy }: {
  initial: string | null; options: { id: string; label: string }[];
  copy: { title: string; placeholder: string; save: string; pending: string; ok: string; unavailable: string; locked: string; hint: string };
}) {
  const [state, action, pending] = useActionState(linkVisitEvent, "");
  return <form action={action} className="grid gap-2">
    <label className="grid gap-1 font-bold">{copy.title}
      <select name="event" required defaultValue={initial ?? ""} className="min-h-12 rounded-lg border border-ink bg-night-3 px-3">
        <option value="">{copy.placeholder}</option>
        {options.map(e => <option key={e.id} value={e.id}>{e.label}</option>)}
      </select>
    </label>
    <p>{copy.hint}</p>
    <button disabled={pending} className="min-h-11 justify-self-start font-black underline">{pending ? copy.pending : copy.save}</button>
    {(state === "ok" || state === "unavailable" || state === "locked") && <p role="status">{copy[state]}</p>}
  </form>;
}
