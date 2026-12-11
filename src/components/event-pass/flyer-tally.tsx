"use client";

import { useEffect, useState } from "react";
import type { RoundTally } from "@/lib/event-pass/flyer-model";

export function FlyerTally({ href, copy }: { href: string; copy: { title: string; total: string; early: string; late: string; disconnected: string } }) {
  const [tallies, setTallies] = useState<RoundTally[]>();
  const [disconnected, setDisconnected] = useState(false);

  useEffect(() => {
    let ended = false;
    let timer: ReturnType<typeof setTimeout>;
    let controller: AbortController | undefined;
    async function refresh() {
      if (document.visibilityState === "visible") {
        controller = new AbortController();
        const signal = controller.signal;
        const timeout = setTimeout(() => controller?.abort(), 4000);
        try {
          const response = await fetch(href, { cache: "no-store", signal });
          if (!response.ok) throw new Error("tally unavailable");
          const result = await response.json() as { tallies: RoundTally[] };
          if (!ended) { setTallies(result.tallies); setDisconnected(false); }
        } catch {
          if (!ended) setDisconnected(true);
        } finally { clearTimeout(timeout); }
      }
      if (!ended) timer = setTimeout(() => void refresh(), 5000);
    }
    void refresh();
    return () => { ended = true; clearTimeout(timer); controller?.abort(); };
  }, [href]);

  return <section className="mb-5 grid gap-2 rounded-xl border-2 border-ink bg-night-2 p-4">
    <h2 className="text-2xl">{copy.title}</h2>
    <dl className="flex flex-wrap gap-4">
      <div>
        <dt className="font-bold">{copy.total}</dt>
        <dd className="font-mono text-2xl font-black">{tallies?.reduce((total, round) => total + round.count, 0) ?? "…"}</dd>
      </div>
      {(["early", "late"] as const).map(bucket => <div key={bucket}>
        <dt className="font-bold">{copy[bucket]}</dt>
        <dd className="font-mono text-2xl font-black">{tallies?.find(r => r.bucket === bucket)?.count ?? (tallies ? "—" : "…")}</dd>
      </div>)}
    </dl>
    {disconnected && <p role="status">{copy.disconnected}</p>}
  </section>;
}
