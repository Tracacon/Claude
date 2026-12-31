import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import QRCode from "qrcode";
import { ParkMonitor } from "@/components/entry/park-monitor";
import { DeskScreen } from "@/components/entry/desk-stage";
import { EntryDisplay } from "@/components/entry/entry-display";
import { readDeskWaitEnabled } from "@/lib/desk-wait-data";
import { isPushConfigured } from "@/lib/push";
import { getMyProfile, requireRole } from "@/lib/auth";
import { entryApiUrl } from "@/lib/entry-state";
import { readEntry, readParkTimes } from "@/lib/entry-data";
import { getEvent } from "@/lib/events";
import { monitorDays } from "@/lib/monitor-days";
import "@/app/entry-projection.css";
import "@/app/park-monitor.css";

export async function generateMetadata({ params }: PageProps<"/[locale]/einlass/[id]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Entry" });
  return { title: t("title"), robots: { index: false, follow: false } };
}

export default async function EntryPage({ params, searchParams }: PageProps<"/[locale]/einlass/[id]">) {
  const { locale, id } = await params;
  const options = await searchParams;
  setRequestLocale(locale);
  const rehearsal = options.probe === "1";
  const desk = options.tageskasse === "1";
  const screen = options.bildschirm === "1";
  if (rehearsal) await requireRole("team", "admin");
  const e = await getEvent(id);
  if (!e?.published) notFound();
  const base = `/${locale}/einlass/${id}`;
  const query = [rehearsal ? "probe=1" : "", desk ? "tageskasse=1" : ""].filter(Boolean).join("&");
  const guestUrl = `https://tracacon-app.sm-f98.workers.dev${base}${query ? `?${query}` : ""}`;
  const digitalWait = await readDeskWaitEnabled(id,rehearsal);
  // Ein Monitor am Eingang: Einlasszeiten, Einlassstopp und Wartenummern. ?park=1 bleibt für offene Fenster gültig.
  if (!desk && (screen || options.park === "1")) {
    const [state, times, guestQr] = await Promise.all([
      readEntry(id, rehearsal).catch(() => null), readParkTimes(id).catch(() => null), QRCode.toDataURL(guestUrl, { margin: 2, width: 480 }),
    ]);
    const deskWaitQr = await QRCode.toDataURL(`${guestUrl}${query ? "&" : "?"}tageskasse=1`, { margin: 2, width: 480 });
    return <ParkMonitor setup={{ ...monitorDays(e, locale), eventId: id, eventName: e.name, times, rehearsal, guestQr, deskWaitQr }} initial={state}
      statusUrl={rehearsal ? `${base}/status?probe=1` : entryApiUrl(id, false)}
      deskUrl={rehearsal ? `${base}/status?probe=1&tageskasse=1` : entryApiUrl(id, true)} />;
  }
  const initial = await readEntry(id, rehearsal, false, desk).catch(() => null);
  const statusUrl = rehearsal ? `${base}/status?probe=1${desk ? "&tageskasse=1" : ""}` : entryApiUrl(id, desk);
  if (screen) {
    const guestQr = await QRCode.toDataURL(guestUrl, { margin: 2, width: 480 });
    return <DeskScreen setup={{ eventId: id, eventName: e.name, rehearsal, guestQr, digitalWait, issueWindow: { starts: Date.parse(e.starts_at)-4*3600_000, ends: Date.parse(e.ends_at) } }} initial={initial} statusUrl={statusUrl} />;
  }
  const profile = desk && digitalWait ? await getMyProfile() : null;
  return <EntryDisplay initial={initial} statusUrl={statusUrl} desk={desk} eventId={id} eventName={e.name} eventHref={`/termine/${id}`} rehearsal={rehearsal} digitalWait={digitalWait} signedIn={!!profile?.nickname} pushAvailable={digitalWait && isPushConfigured()} />;
}
