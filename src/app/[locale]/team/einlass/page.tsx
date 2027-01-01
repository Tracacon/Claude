import { AreaHeader } from "@/components/area-navigation";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { requireRole } from "@/lib/auth";
import { getEvents } from "@/lib/events";
import { eventDay } from "@/lib/event-format";

export const metadata: Metadata = { robots: { index: false, follow: false } };
export default async function EntryEvents({ params }: PageProps<"/[locale]/team/einlass">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const admin = (await requireRole("team", "admin")).role === "admin";
  const desk = admin ? "" : "tageskasse=1";
  const [t, hall, wait, events] = await Promise.all([getTranslations("Entry"), getTranslations("Hall"),getTranslations("EntryWait"), getEvents()]);
  return <div className="mx-auto max-w-3xl space-y-5">
    <Link className="link inline-flex min-h-11 items-center gap-2 text-sm" href="/team"><span aria-hidden>←</span>{t("backTeam")}</Link>
    <AreaHeader title={t(admin ? "title" : "desk")} intro={t("selectEvent")} />
    {!events.length && <p className="card">{t("noEvents")}</p>}
    <ul className="grid gap-3">
      {events.map(e => <li className="card space-y-3" key={e.id}>
        <h2 className="text-xl font-extrabold">{e.name}</h2>
        <p className="!mt-1 text-sm text-cream/75">{eventDay(e, locale)}</p>
        <div className="grid gap-2 sm:flex">
          <Link className="btn-ghost min-h-11" href={`/team/einlass/${e.id}?probe=1${desk && `&${desk}`}`}>{t("rehearsal")}</Link>
          <Link className="btn-ghost min-h-11 border-brand-ink/60" href={`/team/einlass/${e.id}${desk && `?${desk}`}`}>{t(admin ? "live" : "liveDesk")}</Link>
          <Link className="btn-ghost min-h-11" href={`/team/einlass/${e.id}/warteliste`}>{wait("scannerTitle")}</Link>
          <Link className="btn-ghost min-h-11" href={`/team/einlass/${e.id}/zaehler`}>{hall("page")}</Link>
        </div>
      </li>)}
    </ul>
  </div>;
}
