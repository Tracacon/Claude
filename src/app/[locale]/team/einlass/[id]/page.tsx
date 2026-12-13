import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import QRCode from "qrcode";
import { Link } from "@/i18n/navigation";
import { KasseDesk } from "@/components/kasse/kasse-desk";
import { kasseState } from "@/lib/actions/kasse";
import { EntryConsole } from "@/components/entry/entry-console";
import { requireRole } from "@/lib/auth";
import { getEvent } from "@/lib/events";
import { readEntry } from "@/lib/entry-data";

export const metadata: Metadata = { robots: { index: false, follow: false } };
export default async function EntryControl({ params, searchParams }: PageProps<"/[locale]/team/einlass/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  await requireRole("team", "admin");
  const settings = await searchParams;
  const rehearsal = settings.probe === "1";
  const desk = settings.tageskasse === "1";
  const deskSuffix = desk ? "&tageskasse=1" : "";
  const guestSuffix = rehearsal ? `?probe=1${deskSuffix}` : desk ? "?tageskasse=1" : "";
  const event = await getEvent(id);
  if (!event?.published) notFound();
  const t = await getTranslations("Entry");
  const [state, kasse] = await Promise.all([
    readEntry(id, rehearsal, true, desk).catch(() => null),
    kasseState({event:id,rehearsal,at:rehearsal?"12:00":null}).catch(() => ({error:"unavailable"} as const)),
  ]);
  const base = `/${locale}/einlass/${id}`;
  const qr = rehearsal ? null : await QRCode.toDataURL(`https://tracacon-app.sm-f98.workers.dev${base}${guestSuffix}`, { margin: 3, width: 300 });

  return <div className={desk ? "space-y-2" : "space-y-4"}>
    <Link href="/team/einlass" className="link">{t("backEvents")}</Link>
    <header>
      <p className="kicker">{t(rehearsal ? "practiceBadge" : "live")}</p>
      {desk
        ? <h1 className="text-base font-bold">{t("desk")} <span className="text-xs font-normal text-cream/75">· {event.name}</span></h1>
        : <><h1 className="text-2xl font-bold">{event.name}: {t("title")}</h1>
        <p className="text-sm text-cream/75">{t(rehearsal ? "practiceHelp" : "liveHelp")}</p></>}

    </header>
    <nav className="flex flex-wrap gap-2" aria-label={t("queueChoice")}>
      <Link aria-current={!desk ? "page" : undefined} className={!desk ? "btn-primary" : "btn-ghost"} href={`/team/einlass/${id}${rehearsal ? "?probe=1" : ""}`}>{t("admissionLane")}</Link>
      <Link aria-current={desk ? "page" : undefined} className={desk ? "btn-primary" : "btn-ghost"} href={`/team/einlass/${id}?${rehearsal ? "probe=1&" : ""}tageskasse=1`}>{t("desk")}</Link>
    </nav>
    {!desk && <EntryConsole key="entry-console" desk={desk} eventId={id} rehearsal={rehearsal} initial={state} statusUrl={`${base}/status?team=1${rehearsal ? "&probe=1" : ""}${deskSuffix}`}
      screenUrl={`${base}?bildschirm=1${rehearsal ? "&probe=1" : ""}${deskSuffix}`}
      guestUrl={`${base}${guestSuffix}`} qr={qr} />}
    {!("error" in kasse) && <KasseDesk key={desk ? "kasse-desk" : "kasse-entry"} eventId={id} rehearsal={rehearsal} initial={kasse} desk={desk}/>}
    {desk && !("error" in kasse) && <section className="card space-y-2">
      <a className="btn-ghost" href={`${base}?bildschirm=1${rehearsal?"&probe=1":""}${deskSuffix}`} target="_blank" rel="noopener noreferrer">{t("screenOpen")}</a>
      <a className="link" href={`${base}${guestSuffix}`}>{t("deskGuest")}</a>
      {/* eslint-disable-next-line @next/next/no-img-element -- servergenerierter QR */}
      {qr && <img className="size-44 rounded-lg" width={176} height={176} src={qr} alt={t("guestQr")} />}
    </section>}
    {desk && "error" in kasse && <p className="card border-danger">{(await getTranslations("Kasse"))("errors.unavailable")}</p>}

  </div>;
}
