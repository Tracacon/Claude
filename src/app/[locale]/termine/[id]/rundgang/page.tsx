import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { TourFrame } from "@/components/tour-frame";
import { getEvent } from "@/lib/events";
import { hasDasKHallPlan } from "@/lib/event-hall-plan";
import { fromWorld } from "@/lib/world-maps";
import { parsePublicStand, tourBackHref } from "@/lib/tour-stand-link";

export default async function SharedTourPage({ params, searchParams }: PageProps<"/[locale]/termine/[id]/rundgang">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  if (process.env.RUNDGANG_TEST !== "1") notFound();
  const event = await getEvent(id);
  if (!event || !hasDasKHallPlan(event)) notFound();
  const sp = await searchParams;
  const selected = parsePublicStand(sp.stand);
  const world = fromWorld(sp.von, sp.stand);
  const t = await getTranslations("Events");
  return (
    <section>
      <h1 className="sr-only">{t("tourSharedHeading")}</h1>
      <TourFrame
        title={t("tourSharedHeading")}
        backHref={world ? "/messewelt" : tourBackHref(id, selected?.internalStand)}
        backLabel={world ? (await getTranslations("World"))("backWorld") : t("tourSharedBack")}
        eventId={event.id}
        locale={locale}
        initialStand={selected?.publicStand ?? null}
      />
    </section>
  );
}
