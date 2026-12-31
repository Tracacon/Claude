import { AreaHeader } from "@/components/area-navigation";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { requireRole } from "@/lib/auth";
import { getEvents } from "@/lib/events";
import { eventDay } from "@/lib/event-format";
import { entryControllable } from "@/lib/monitor-days";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Hallenzähler als eigener Menüpunkt für Team und Admins: Event wählen, dann Probe oder echter Messetag */
export default async function HallEvents({ params }: PageProps<"/[locale]/team/hallenzaehler">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole("team", "admin");
  const [t, entry, events] = await Promise.all([getTranslations("Hall"), getTranslations("Entry"), getEvents()]);
  const now = await requestTime();
  return <div className="mx-auto max-w-3xl space-y-5">
    <Link className="link inline-flex min-h-11 items-center gap-2 text-sm" href="/team"><span aria-hidden>←</span>{entry("backTeam")}</Link>
    <AreaHeader title={t("page")} intro={t("menuIntro")} />
    {!events.length && <p className="card">{entry("noEvents")}</p>}
    <ul className="grid gap-3">
      {events.map((e) => {
        const open = entryControllable(e, now);
        return <li className="card space-y-3" key={e.id}>
          <h2 className="text-xl font-extrabold">{e.name}</h2>
          <p className="!mt-1 text-sm text-cream/75">{eventDay(e, locale)}</p>
          <div className="grid gap-2 sm:flex">
            <Link className="btn-ghost min-h-11" href={`/team/einlass/${e.id}/zaehler?probe=1`}>{entry("rehearsal")}</Link>
            <Link className="btn-ghost min-h-11 border-brand-ink/60" href={`/team/einlass/${e.id}/zaehler`}>{t("liveCount")}</Link>
          </div>
          {!open && <p className="text-sm text-cream/75">{t("liveLater")}</p>}
        </li>;
      })}
    </ul>
  </div>;
}

async function requestTime() { return Date.now(); }
