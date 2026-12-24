import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import QRCode from "qrcode";
import { Link } from "@/i18n/navigation";
import { RehearsalReset } from "@/components/kasse/rehearsal-reset";
import { KasseDesk } from "@/components/kasse/kasse-desk";
import { kasseState } from "@/lib/actions/kasse";
import { ParkTimesForm } from "@/components/entry/park-times-form";
import { EntryConsole } from "@/components/entry/entry-console";
import { requireRole } from "@/lib/auth";
import { getEvent } from "@/lib/events";
import { readEntry, readParkTimes } from "@/lib/entry-data";
import { HOMEPAGE_PRICES } from "@/lib/kasse";
import { parkClock } from "@/lib/park-monitor";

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
  const [state, kasse, park] = await Promise.all([
    readEntry(id, rehearsal, true, desk).catch(() => null),
    kasseState({event:id,rehearsal,at:rehearsal?"12:00":null}).catch(() => ({error:"unavailable"} as const)),
    desk ? null : readParkTimes(id).then((times) => ({ times }), () => null),
  ]);
  const endSeconds = parkClock(Date.parse(event.ends_at), event.timezone || "Europe/Berlin").seconds;
  const from = (key: string) => HOMEPAGE_PRICES.find((tier) => tier.key === key)!.from;
  const suggestion = { early: from("early"), regular: from("regular"), late: from("late"),
    ends: `${String(Math.floor(endSeconds / 3600)).padStart(2, "0")}:${String(Math.floor(endSeconds / 60) % 60).padStart(2, "0")}` };
  const base = `/${locale}/einlass/${id}`;
  const qr = rehearsal ? null : await QRCode.toDataURL(`https://tracacon-app.sm-f98.workers.dev${base}${guestSuffix}`, { margin: 3, width: 300 });

  return <div className={desk ? "space-y-2" : "space-y-4"}>
    <Link href="/team/einlass" className="link inline-flex min-h-11 items-center gap-2 text-sm"><span aria-hidden>←</span>{t("backEvents")}</Link>
    <header className={`rounded-xl border border-line bg-night-2 ${desk ? "px-3 py-2" : "px-4 py-3"}`}>
      <p className={`inline-flex rounded-full border border-line px-2 py-0.5 text-xs font-extrabold ${rehearsal ? "bg-sun/25 text-cream" : "bg-brand/15 text-cream"}`}>
        {t(rehearsal ? "practiceBadge" : "live")}
      </p>
      {desk
        ? <h1 className="mt-1 text-xl font-extrabold">{t("desk")} <span className="text-sm font-bold text-cream/75">· {event.name}</span></h1>
        : <><h1 className="mt-1 text-2xl font-extrabold">{t("title")}</h1>
        <p className="text-sm font-bold">{event.name}</p>
        <p className="mt-0.5 text-sm text-cream/75">{t(rehearsal ? "practiceHelp" : "liveHelp")}</p></>}
      {rehearsal && <RehearsalReset event={id} />}
    </header>
    <nav className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-night-2 p-1" aria-label={t("queueChoice")}>
      <Link aria-current={!desk ? "page" : undefined} className={!desk ? "btn-primary min-h-11 text-center" : "btn-ghost min-h-11 text-center"} href={`/team/einlass/${id}${rehearsal ? "?probe=1" : ""}`}>{t("admissionLane")}</Link>
      <Link aria-current={desk ? "page" : undefined} className={desk ? "btn-primary min-h-11 text-center" : "btn-ghost min-h-11 text-center"} href={`/team/einlass/${id}?${rehearsal ? "probe=1&" : ""}tageskasse=1`}>{t("desk")}</Link>
    </nav>
    {!desk && <ParkTimesForm eventId={id} saved={park?.times ?? null} ready={park !== null} suggestion={suggestion}
      screenUrl={`${base}?park=1`} tryUrl={`${base}?park=1&probe=1`} />}
    {!desk && <EntryConsole key="entry-console" desk={desk} eventId={id} rehearsal={rehearsal} initial={state} statusUrl={`${base}/status?team=1${rehearsal ? "&probe=1" : ""}${deskSuffix}`}
      screenUrl={`${base}?bildschirm=1${rehearsal ? "&probe=1" : ""}${deskSuffix}`}
      guestUrl={`${base}${guestSuffix}`} qr={qr} />}
    {!("error" in kasse) && <KasseDesk key={desk ? "kasse-desk" : "kasse-entry"} eventId={id} rehearsal={rehearsal} initial={kasse} desk={desk}/>}
    {desk && !("error" in kasse) && <section className="card space-y-2">
      <div className="flex flex-wrap gap-2">
        <a className="btn-ghost min-h-11" href={`${base}?bildschirm=1${rehearsal?"&probe=1":""}${deskSuffix}`} target="_blank" rel="noopener noreferrer">{t("screenOpen")}</a>
        <a className="btn-ghost min-h-11" href={`${base}${guestSuffix}`}>{t("deskGuest")}</a>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- servergenerierter QR */}
      {qr && <img className="size-44 rounded-lg" width={176} height={176} src={qr} alt={t("guestQr")} />}
    </section>}
    {desk && "error" in kasse && <p className="card border-danger" role="alert">{(await getTranslations("Kasse"))("errors.unavailable")}</p>}

  </div>;
}
