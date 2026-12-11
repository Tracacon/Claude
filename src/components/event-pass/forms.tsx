"use client";

import { useActionState } from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";

type PassAction = (state: string, form: FormData) => Promise<string>;
type Messages = Record<string, string>;
const style = "min-h-12 rounded-lg border-2 border-ink bg-btn px-4 py-2 font-black text-on-btn disabled:opacity-50";
export function RefreshTicket({ label }: { label: string }) {
  const router = useRouter();
  return <button type="button" className="mt-2 min-h-11 font-black underline" onClick={() => router.refresh()}>{label}</button>;
}

export function GuestForm({ copy, submitAction }: { copy: Messages; submitAction: PassAction }) {
  const [result, action, pending] = useActionState(submitAction, "");
  return (
    <form action={action} className="grid gap-3">
      <label htmlFor="venue-code" className="font-bold">{copy.label}</label>
      <input id="venue-code" name="code" maxLength={20} autoCapitalize="characters" autoComplete="off"
        spellCheck={false} required className="min-h-12 rounded-lg border-2 border-ink bg-night-3 px-3 font-mono uppercase" />
      <button className={style} disabled={pending}>{pending ? copy.pending : copy.submit}</button>
      {result && result !== "registered" && <p role="status">{copy[result] ?? copy.unavailable}</p>}
    </form>
  );
}

export function StaffForm({ round, id, revision, kind, button, copy, children, disabled, submitAction }: {
  round: string; id: string; revision: number; kind: string; button: string; copy: Messages;
  children?: ReactNode; disabled?: boolean; submitAction: PassAction;
}) {
  const [result, action, pending] = useActionState(submitAction, "");
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="round" value={round}/>
      <input type="hidden" name="id" value={id}/>
      <input type="hidden" name="revision" value={revision}/>
      <input type="hidden" name="action" value={kind}/>
      {children}
      <button className={style} disabled={pending || disabled}>{pending ? copy.pending : button}</button>
      {result && <p role="status" className="text-sm">{copy[result] ?? copy.unavailable}</p>}
    </form>
  );
}

export function ProbeButton({ submitAction, label, error, pendingLabel }: {
  submitAction: PassAction; label: string; error: string; pendingLabel: string;
}) {
  const [result, action, pending] = useActionState(submitAction, "");
  return <form action={action} className="grid gap-2">
    <button className={style} disabled={pending}>{pending ? pendingLabel : label}</button>
    {result === "unavailable" && <p role="status">{error}</p>}
  </form>;
}
