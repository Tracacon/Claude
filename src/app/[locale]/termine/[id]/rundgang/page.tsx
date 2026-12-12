import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getEvent } from "@/lib/events";
import { hasDasKHallPlan } from "@/lib/event-hall-plan";

export default async function SharedTourPage({params}: PageProps<"/[locale]/termine/[id]/rundgang">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  if (process.env.RUNDGANG_TEST !== "1") notFound();
  const event = await getEvent(id);
  if (!event || !hasDasKHallPlan(event)) notFound();
  const t = await getTranslations("Events");
  return (
    <section className="space-y-3">
      <Link href={`/termine/${id}#hallenplan`} className="link">← {t("tourSharedBack")}</Link>
      <h1 className="text-2xl">{t("tourSharedHeading")}</h1>
      <p className="text-sm text-cream/75">{t("tourSharedDescription")}</p>
      <iframe
        title={t("tourSharedHeading")}
        src="/rundgang-das-k/index.html"
        allow="fullscreen"
        className="block h-[min(88dvh,68rem)] min-h-[27rem] w-full rounded-2xl border-2 border-ink bg-night"
      />
    </section>
  );
}
