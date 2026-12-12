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
  const [t, events] = await Promise.all([getTranslations("Entry"), getEvents()]);
  return <div className="space-y-4">
    <Link className="link" href="/team">{t("backTeam")}</Link>
    <h1 className="text-2xl font-bold">{t("title")}</h1>
    <p>{t("selectEvent")}</p>
    {!events.length && <p className="card">{t("noEvents")}</p>}
    <ul className="grid gap-3">
      {events.map(e => <li className="card space-y-3" key={e.id}>
        <h2 className="font-bold">{e.name}</h2><p className="text-sm">{eventDay(e, locale)}</p>
        <div className="flex flex-wrap gap-2">
          <Link className="btn-primary" href={`/team/einlass/${e.id}?probe=1`}>{t("rehearsal")}</Link>
          <Link className="btn-ghost" href={`/team/einlass/${e.id}`}>{t("live")}</Link>
        </div>
      </li>)}
    </ul>
  </div>;
}
