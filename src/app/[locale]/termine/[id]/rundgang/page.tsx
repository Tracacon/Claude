import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { TourFrame } from "@/components/tour-frame";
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
    <section>
      <h1 className="sr-only">{t("tourSharedHeading")}</h1>
      <TourFrame title={t("tourSharedHeading")} backHref={`/termine/${id}#hallenplan`} backLabel={t("tourSharedBack")} eventId={event.id} locale={locale} />
    </section>
  );
}
