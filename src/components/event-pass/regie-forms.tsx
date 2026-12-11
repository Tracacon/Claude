"use client";

import { useActionState } from "react";
import { saveRegieSchedule, setRegieLive } from "@/lib/event-pass/regie-actions";
import { regieFields, type RegieForm, type RegieStatus } from "@/lib/event-pass/regie-model";
import type { Bucket } from "@/lib/event-pass/model";

type Feedback = Record<RegieStatus, string>;
const input = "min-h-12 rounded-lg border border-ink bg-night-3 px-3";
const button = "min-h-12 rounded-lg border-2 border-ink bg-btn px-4 font-black text-on-btn disabled:opacity-55";

export function RegieSchedule({ initial, locked, copy }: { initial: RegieForm; locked: boolean; copy: {
  date: string; buckets: Record<Bucket, string>; fields: readonly string[];
  save: string; pending: string; feedback: Feedback; hint: string;
} }) {
  const [status, action, pending] = useActionState(saveRegieSchedule, "idle");
  return <form action={action} className="grid gap-3">
    <fieldset disabled={locked || pending} className="grid gap-4 disabled:opacity-75">
      <label className="grid max-w-xs gap-1 font-bold">{copy.date}
        <input type="date" name="date" defaultValue={initial.date} required className={input}/>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        {(["early", "late"] as const).map((bucket, index) => <fieldset key={bucket} className="grid gap-3 rounded-xl border border-ink p-3">
          <legend className="px-2 text-lg font-black">{copy.buckets[bucket]}</legend>
          {regieFields.slice(index * 4, index * 4 + 4).map((key,i) => <label key={key} className="grid gap-1 font-bold">
            {copy.fields[i]}
            <input type="time" name={key} defaultValue={initial[key]} required className={input}/>
          </label>)}
        </fieldset>)}
      </div>
      {!locked && <button className={`${button} justify-self-start`}>{pending ? copy.pending : copy.save}</button>}
    </fieldset>
    {locked && <p>{copy.hint}</p>}
    {status !== "idle" && <p role="status">{copy.feedback[status]}</p>}
  </form>;
}

export function RegieLive({ active, canEnable, copy }: { active: boolean; canEnable: boolean; copy: {
  turnOn: string; turnOff: string; confirm: string; pending: string; feedback: Feedback;
} }) {
  const [status, action, pending] = useActionState(setRegieLive, "idle");
  return <form action={action} className="grid gap-2">
    <input type="hidden" name="switch" value={active ? "off" : "on"} />
    {!active && canEnable && <label className="flex items-start gap-2 font-bold">
      <input className="mt-1 size-4" type="checkbox" name="confirm" value="yes" required />{copy.confirm}
    </label>}
    {(active || canEnable) && <button disabled={pending} className={`${button} justify-self-start`}>
      {pending ? copy.pending : active ? copy.turnOff : copy.turnOn}
    </button>}
    {status !== "idle" && <p role="status">{copy.feedback[status]}</p>}
  </form>;
}
