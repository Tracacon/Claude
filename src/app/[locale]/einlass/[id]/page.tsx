import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import QRCode from "qrcode";
import { EntryDisplay } from "@/components/entry/entry-display";
import { requireRole } from "@/lib/auth";
import { entryApiUrl } from "@/lib/entry-state";
import { readEntry } from "@/lib/entry-data";
import { getEvent } from "@/lib/events";
import "@/app/stage-projection.css";
import "@/app/entry-projection.css";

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
  const guestQr = screen && !rehearsal ? await QRCode.toDataURL(`https://tracacon-app.sm-f98.workers.dev${base}${desk ? `?${deskQuery}` : ""}`, { margin: 3, width: 240 }) : null;
  const initial = await readEntry(id, rehearsal, false, desk).catch(() => null);
  return <EntryDisplay initial={initial} statusUrl={rehearsal ? `${base}/status?probe=1${desk ? `&${deskQuery}` : ""}` : entryApiUrl(id, desk)} screen={screen}
    desk={desk} eventId={id} eventName={e.name} eventHref={`/termine/${id}`} rehearsal={rehearsal} guestQr={guestQr} />;
}
