import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getMyProfile } from "@/lib/auth";
import { getEvent } from "@/lib/events";
import { hasDasKHallPlan } from "@/lib/event-hall-plan";

export default async function TeamTourPage({params}: PageProps<"/[locale]/termine/[id]/rundgang">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  if (process.env.RUNDGANG_TEST !== "1") notFound();
  const profile = await getMyProfile();
  if (!profile?.nickname || (profile.role !== "team" && profile.role !== "admin")) notFound();
  const event = await getEvent(id);
  if (!event || !hasDasKHallPlan(event)) notFound();
  const t = await getTranslations("Events");
  return (
    <section className="space-y-3">
      <Link href={`/termine/${id}#hallenplan`} className="link">← {t("tourTeamBack")}</Link>
      <h1 className="text-2xl">{t("tourTeamHeading")}</h1>
      <p className="text-sm text-cream/75">{t("tourTeamDescription")}</p>
      <iframe
        title={t("tourTeamHeading")}
        src="/rundgang-das-k/index.html"
        allow="fullscreen"
        className="block h-[min(79dvh,68rem)] min-h-[28rem] w-full rounded-2xl border-2 border-ink bg-night"
      />
    </section>
  );
}
