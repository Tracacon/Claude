"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { OutreachContact } from "@/lib/dealer-outreach";

export function BulkOutreach({ contacts, event, url, portal = false }: { contacts: OutreachContact[]; event: string; url: string; portal?: boolean }) {
  const t = useTranslations("DealerOutreach");
  const [picked, setPicked] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [copied, setCopied] = useState<"ok" | "manual" | null>(null);
  const selected = contacts.filter(c => picked.includes(c.key));
  const open = contacts.filter(c => c.status !== "approved" && c.status !== "rejected");
  const message = t(portal ? "portalMessage" : "message", { event, url });
  if (!contacts.length) return null;

  function choose(keys: string[]) {
    setPicked(keys);
    setReady(false);
    setCopied(null);
  }

  return (
    <section className="space-y-3 rounded-xl border border-cream/20 p-3">
      <h3 className="font-semibold">{t("title")}</h3>
      <p className="text-sm text-cream/70">{t(portal ? "portalIntro" : "intro")}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-ghost" onClick={() => choose(open.map(c => c.key))} disabled={!open.length}>{t("selectOpen")}</button>
        <button type="button" className="btn-ghost" onClick={() => choose(contacts.map(c => c.key))}>{t("selectAll")}</button>
        <button type="button" className="btn-ghost" onClick={() => choose([])} disabled={!selected.length}>{t("clear")}</button>
      </div>
      <fieldset className="max-h-72 overflow-y-auto rounded-lg border border-cream/10 p-2">
        <legend className="px-1 text-sm font-semibold">{t("selection")}</legend>
        {contacts.map(c => (
          <label key={c.key} className="flex cursor-pointer items-start gap-2 rounded-lg px-1 py-2 text-sm hover:bg-tint/5">
            <input type="checkbox" className="mt-1 shrink-0" checked={picked.includes(c.key)}
              onChange={e => choose(e.target.checked ? [...picked, c.key] : picked.filter(k => k !== c.key))} />
            <span className="min-w-0 break-words">
              <strong>{c.name}</strong>{c.stand === null ? "" : ` · ${t("stand", { nr: c.stand })}`}
              <span className="block text-xs text-cream/70">{t(c.status)}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <button type="button" className="btn-primary" disabled={!selected.length} onClick={() => setReady(true)}>
        {t("prepare", { count: selected.length })}
      </button>
      {ready && selected.length > 0 && (
        <div className="space-y-2 rounded-lg bg-brand/10 p-3">
          <p className="text-sm">{t(portal ? "portalShareHint" : "shareHint")}</p>
          <textarea aria-label={t("draft")} readOnly value={message} className="input text-sm" rows={6} onFocus={e => e.currentTarget.select()} />
          <div className="flex flex-wrap gap-2">
            <a className="btn-primary" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">{t("whatsapp")}</a>
            <button type="button" className="btn-ghost" onClick={async () => {
              try {
                await navigator.clipboard.writeText(message);
                setCopied("ok");
              } catch {
                setCopied("manual");
              }
            }}>{t("copy")}</button>
          </div>
          {copied && <p role="status" className="text-sm">{t(copied === "ok" ? "copied" : "copyManual")}</p>}
        </div>
      )}
    </section>
  );
}
