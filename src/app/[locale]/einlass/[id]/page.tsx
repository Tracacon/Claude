import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import QRCode from "qrcode";
import { ParkMonitor } from "@/components/entry/park-monitor";
import { EntryDisplay } from "@/components/entry/entry-display";
import { requireRole } from "@/lib/auth";
import { entryApiUrl } from "@/lib/entry-state";
import { readEntry, readParkTimes } from "@/lib/entry-data";
import { eventDay } from "@/lib/event-format";
import { getEvent } from "@/lib/events";
import { parkClock } from "@/lib/park-monitor";
import "@/app/stage-projection.css";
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
  const deskQuery = desk ? "tageskasse=1" : "";
  const screen = options.bildschirm === "1";
  if (rehearsal) await requireRole("team", "admin");
  const e = await getEvent(id);
  if (!e?.published) notFound();
  const base = `/${locale}/einlass/${id}`;
  const query = [rehearsal ? "probe=1" : "", desk ? "tageskasse=1" : ""].filter(Boolean).join("&");
  const guestUrl = `https://tracacon-app.sm-f98.workers.dev${base}${query ? `?${query}` : ""}`;
  // Ein Monitor am Eingang: Einlasszeiten, Einlassstopp und Wartenummern. ?park=1 bleibt für offene Fenster gültig.
  if (!desk && (screen || options.park === "1")) {
    // In der Probe kommt der Teamstand mit, damit die Knöpfe am Monitor die ausgegebenen Nummern kennen.
    const [state, times, guestQr] = await Promise.all([
      readEntry(id, rehearsal, rehearsal, false).catch(() => null), readParkTimes(id).catch(() => null), QRCode.toDataURL(guestUrl, { margin: 2, width: 480 }),
    ]);
    const timeZone = e.timezone || "Europe/Berlin";
    return <ParkMonitor eventId={id} eventName={e.name} timeZone={timeZone} rehearsal={rehearsal} initial={state} initialTimes={times} guestQr={guestQr}
      firstDay={parkClock(Date.parse(e.starts_at), timeZone).date} lastDay={parkClock(Date.parse(e.ends_at), timeZone).date} dayLabel={eventDay(e, locale)}
      statusUrl={rehearsal ? `${base}/status?team=1&probe=1` : entryApiUrl(id, false)} />;
  }
  const guestQr = screen && !rehearsal ? await QRCode.toDataURL(guestUrl, { margin: 3, width: 240 }) : null;
  const initial = await readEntry(id, rehearsal, false, desk).catch(() => null);
  return <EntryDisplay initial={initial} statusUrl={rehearsal ? `${base}/status?probe=1${desk ? `&${deskQuery}` : ""}` : entryApiUrl(id, desk)} screen={screen}
    desk={desk} eventId={id} eventName={e.name} eventHref={`/termine/${id}`} rehearsal={rehearsal} guestQr={guestQr} />;
}
