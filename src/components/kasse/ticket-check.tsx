"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { kasseTicketCheck } from "@/lib/actions/kasse";
import { ticketText, type KasseTicketCheck } from "@/lib/kasse";

/** Ticket der Tageskasse am Einlass: eine Nummer eintippen, eine Person oder den ganzen Kauf einlassen. */
export function TicketCheck({ event, rehearsal, entryOpen, afterAdmit }: { event: string; rehearsal: boolean; entryOpen: boolean; afterAdmit: () => Promise<unknown> }) {
  const t = useTranslations("Kasse");
  const [code, setCode] = useState("");
  const [ticket, setTicket] = useState<KasseTicketCheck | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState(0);
  const [pending, start] = useTransition();

  function run(admit: "one" | "all" | null) {
    const value = admit ? ticket?.code ?? code : code;
    setError(""); setDone(0);
    if (!admit) setTicket(null);
    start(async () => {
      try {
        const res = await kasseTicketCheck({ event, rehearsal, code: value.trim(), admit });
        if ("error" in res) { setError(res.error); if (admit) await check(value); return; }
        setTicket(res);
        if (admit) { setDone(res.admittedNow); await afterAdmit(); }
      } catch { setError("unavailable"); }
    });
  }
  async function check(value: string) {
    const res = await kasseTicketCheck({ event, rehearsal, code: value.trim(), admit: null }).catch(() => null);
    if (res && !("error" in res)) setTicket(res);
  }

  const tickets = ticket?.tickets ?? [];
  const open = tickets.filter((x) => !x.admitted).length;
  const mine = ticket?.code ? tickets.find((x) => x.code === ticket.code) : null;
  return <section className="card space-y-3" aria-label={t("ticketCheck")}>
    <div>
      <h2 className="text-xl font-bold">{t("ticketCheck")}</h2>
      <p className="text-sm text-cream/75">{t("ticketCheckHelp")}</p>
    </div>
    <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); run(null); }}>
      <label className="min-w-40 flex-1"><span className="label">{t("ticketNumber")}</span>
        <input className="input font-mono text-xl uppercase tracking-widest" value={code} autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={40}
          placeholder="ABC 123" disabled={pending} onChange={(e) => { setCode(e.target.value); setTicket(null); setError(""); setDone(0); }} />
      </label>
      <button type="submit" className="btn-primary min-h-11" disabled={pending || code.trim().length < 4}>{t("checkTicket")}</button>
    </form>
    {error && <p role="alert" className="error">{t.has(`errors.${error}`) ? t(`errors.${error}`) : t("errors.unavailable")}</p>}
    {done > 0 && <p role="status" className="rounded-xl border-2 border-ok bg-ok/15 px-3 py-2 text-lg font-extrabold">{t("admittedNow", { count: done })}</p>}
    {ticket && <div className="space-y-2 rounded-xl border border-line p-3">
      <p className="font-bold">{t("ticketSale", { tier: ticket.tier, persons: ticket.persons })}</p>
      {mine && <p className={`text-lg font-extrabold ${mine.admitted ? "text-danger" : "text-ok"}`}>
        {ticketText(mine.code)} · {mine.label} · {t(mine.admitted ? "ticketUsedShort" : "ticketValid")}</p>}
      {tickets.length > 1 && <details>
        <summary className="cursor-pointer text-sm">{t("ticketAll", { open, persons: tickets.length })}</summary>
        <ul className="mt-2 grid grid-cols-2 gap-1 text-sm sm:grid-cols-3">
          {tickets.map((x) => <li key={x.code} className={x.admitted ? "line-through opacity-60" : ""}><code>{ticketText(x.code)}</code> · {x.label}</li>)}
        </ul>
      </details>}
      {!entryOpen && open > 0 && <p className="text-sm font-bold text-danger">{t("errors.entry_closed")}</p>}
      <div className="flex flex-wrap gap-2">
        {mine && !mine.admitted && <button type="button" className="btn-primary min-h-12" disabled={pending || !entryOpen} onClick={() => run("one")}>{t("admitOne")}</button>}
        {(open > 1 || (!mine && open > 0)) && <button type="button" className={`${mine ? "btn-ghost" : "btn-primary"} min-h-12`} disabled={pending || !entryOpen} onClick={() => run("all")}>
          {t("admitAll", { count: open })}</button>}
      </div>
    </div>}
  </section>;
}
