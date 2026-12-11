"use client";

import { useActionState } from "react";
import { toggleFlyerPrize } from "@/lib/event-pass/flyer-actions";

export function FlyerPrizeToggle({ round, prize, name, visible, copy }: {
  round: string; prize: string; name: string; visible: boolean;
  copy: { publish: string; hide: string; pending: string; error: string };
}) {
  const [status, action, pending] = useActionState(toggleFlyerPrize, "");
  return <form action={action} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ink p-2">
    <input type="hidden" name="round" value={round}/>
    <input type="hidden" name="prize" value={prize}/>
    <input type="hidden" name="publish" value={visible ? "no" : "yes"}/>
    <strong>{name}</strong>
    <button className="min-h-11 font-bold underline" aria-label={`${visible ? copy.hide : copy.publish}: ${name}`} disabled={pending}>
      {pending ? copy.pending : visible ? copy.hide : copy.publish}
    </button>
    {status === "unavailable" && <p role="status">{copy.error}</p>}
  </form>;
}
