import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { HallGuestInvite } from "@/components/entry/hall-guest-invite";
import { HallCounter } from "@/components/entry/hall-counter";
import { requireRole } from "@/lib/auth";
import { getEvent } from "@/lib/events";
import { entryControllable } from "@/lib/monitor-days";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Hallenzähler fürs Handy an Eingang und Ausgang: Team und Admins zählen, die Höchstzahl setzen nur Admins. */
export default async function HallCount({ params, searchParams }: PageProps<"/[locale]/team/einlass/[id]/zaehler">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const { role } = await requireRole("team", "admin");
  const rehearsal = (await searchParams).probe === "1";
  const event = await getEvent(id);
  if (!event?.published) notFound();
  const [t, entry] = await Promise.all([getTranslations("Hall"), getTranslations("Entry")]);
  const here = `/team/einlass/${id}/zaehler`;
  return <div className="mx-auto max-w-xl space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-x-3">
      <Link href="/team/hallenzaehler" className="link inline-flex min-h-11 items-center gap-2 text-sm"><span aria-hidden>←</span>{t("backEvents")}</Link>
      <Link className="link inline-flex min-h-11 items-center text-sm" href={rehearsal ? here : `${here}?probe=1`}>{entry(rehearsal ? "toLive" : "toPractice")}</Link>
    </div>
    <header className="rounded-xl border border-line bg-night-2 px-4 py-2">
      <p className={`inline-flex rounded-full border border-line px-2 py-0.5 text-xs font-extrabold ${rehearsal ? "bg-sun/25" : "bg-brand/15"}`}>{entry(rehearsal ? "practiceBadge" : "live")}</p>
      <h1 className="text-2xl font-extrabold">{t("page")} <span className="text-sm font-bold text-cream/75">· {event.name}</span></h1>
      <p className="text-sm text-cream/75">{t("pageHelp")}</p>
    </header>
    {!rehearsal && !entryControllable(event, await requestTime()) && <p role="status" className="rounded-xl border-2 border-sun bg-sun/15 px-4 py-3 text-sm font-semibold" data-testid="hall-too-early">
      {t.rich("tooEarly", { link: (c) => <Link className="link" href={`${here}?probe=1`}>{c}</Link> })}</p>}
    <HallGuestInvite key={`guest-${rehearsal}`} event={id} rehearsal={rehearsal}/>
    <HallCounter key={String(rehearsal)} event={id} rehearsal={rehearsal} admin={role === "admin"} station />
  </div>;
}

async function requestTime() { return Date.now(); }
