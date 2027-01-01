"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";

type Network = { audience: "guest" | "dealer" | "team"; ssid: string; password: string };
export async function wifiRequest(id: string, input: object) {
  const response = await fetch(`/api/event-wifi/${id}`, {
    method: "POST", cache: "no-store", credentials: "same-origin",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  });
  if (!response.ok) throw new Error("unavailable");
  return (await response.json()).data;
}
export function EventWifi({ eventId }: { eventId: string }) {
  const t = useTranslations("EventWifi");
  const [networks, setNetworks] = useState<Network[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  async function toggle() {
    if (networks !== null) { setNetworks(null); return; }
    setLoading(true); setError(false);
    try { setNetworks(await wifiRequest(eventId, { action: "read" })); }
    catch { setError(true); }
    finally { setLoading(false); }
  }
  return <section className="rounded-xl border border-brand/40 p-3 space-y-3">
    <button type="button" className="btn-ghost min-h-11 w-full justify-between" onClick={toggle}
      aria-expanded={networks !== null} disabled={loading}>
      <span>{t("title")}</span><span aria-hidden>{networks === null ? "+" : "−"}</span>
    </button>
    {error && <p role="alert" className="text-sm text-cream/80">{t("error")}</p>}
    {networks?.length === 0 && <p className="text-sm text-cream/70">{t("none")}</p>}
    {networks?.map(n => <div key={n.audience} className="space-y-2 rounded-lg bg-night-2 p-3">
      <h3 className="font-bold">{t(n.audience)}</h3>
      <CopyField label={t("ssid")} value={n.ssid} />
      {n.password ? <CopyField label={t("password")} value={n.password}/> : <p className="text-sm">{t("open")}</p>}
    </div>)}
  </section>;
}
function CopyField({ label, value }: {label: string; value: string}) {
  const t = useTranslations("EventWifi");
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true); setTimeout(() => setCopied(false), 2000);
    } catch { setManual(true); }
  }
  return <div className="grid gap-1">
    <span className="text-xs text-cream/70">{label}</span>
    <div className="flex items-center gap-2 min-w-0">
      {manual ? <input className="input min-w-0 flex-1" autoFocus aria-label={label} value={value} readOnly onFocus={e => e.currentTarget.select()}/>
        : <span className="flex-1 min-w-0 break-all select-all">{value}</span>}
      <button type="button" className="btn-ghost min-h-11 shrink-0" onClick={copy} aria-label={`${label}: ${t("copy")}`}>{copied ? t("copied") : t("copy")}</button>
    </div>
  </div>;
}
