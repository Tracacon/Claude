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
  await requireRole("team", "admin");
  const [t, scan, events] = await Promise.all([getTranslations("Entry"), getTranslations("SelfCheckIn"), getEvents()]);
  return <div className="mx-auto max-w-3xl space-y-5">
    <Link className="link inline-flex min-h-11 items-center gap-2 text-sm" href="/team"><span aria-hidden>←</span>{t("backTeam")}</Link>
    <AreaHeader title={t("title")} intro={t("selectEvent")} />
    <Link href="/team/einlass/scanplatz" className="btn-ghost flex min-h-14 items-center justify-between gap-2">{scan("title")} <span className="text-xs font-bold">{scan("badge")} →</span></Link>
    {!events.length && <p className="card">{t("noEvents")}</p>}
    <ul className="grid gap-3">
      {events.map(e => <li className="card space-y-3" key={e.id}>
        <h2 className="text-xl font-extrabold">{e.name}</h2>
        <p className="!mt-1 text-sm text-cream/75">{eventDay(e, locale)}</p>
        <div className="grid gap-2 sm:flex">
          <Link className="btn-ghost min-h-11" href={`/team/einlass/${e.id}?probe=1`}>{t("rehearsal")}</Link>
          <Link className="btn-ghost min-h-11 border-brand-ink/60" href={`/team/einlass/${e.id}`}>{t("live")}</Link>
        </div>
      </li>)}
    </ul>
  </div>;
}
