import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { TourFrame } from "@/components/tour-frame";
import { Link } from "@/i18n/navigation";
import { eventDay } from "@/lib/event-format";
import { ensureEventsFresh } from "@/lib/events";
import { worldEnabled, type WorldMap } from "@/lib/world-maps";
import { getWorldMaps } from "@/lib/world-maps-data";

export const metadata: Metadata = { title: "TRACACON WORLD", robots: { index: false, follow: false } };

async function MapCard({ map, locale, featured = false }: { map: WorldMap; locale: string; featured?: boolean }) {
  const t = await getTranslations("World");
  const ready = map.status === "available";
  return (
    <article data-map={map.config.venueId} data-map-status={map.status} className={`flex min-w-0 flex-col overflow-hidden rounded-2xl border-[3px] border-ink bg-night-2 shadow-pop ${featured ? "sm:col-span-2 sm:grid sm:grid-cols-2" : ""}`}>
      {map.config.preview && (
        <div className={`relative aspect-[16/9] overflow-hidden border-b-[3px] border-ink bg-[#120d17] ${featured ? "sm:aspect-auto sm:min-h-64 sm:border-b-0 sm:border-r-[3px]" : ""}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={map.config.preview} alt={t("previewAlt")} width={900} height={540} className={`h-full w-full object-cover ${featured ? "sm:absolute sm:inset-0" : ""}`} decoding="async" loading="lazy" />
        </div>
      )}
      <div className="flex flex-1 flex-col items-start gap-2 p-4">
        <span className={`inline-flex rounded-md border-2 border-[#120d17] px-2 py-1 text-xs font-extrabold uppercase tracking-wide text-[#120d17] ${ready ? "bg-brand" : map.status === "archive" ? "bg-[#fbf8f3]" : "bg-sun"}`}>
          {t(map.status)}
        </span>
        <h3 className="text-2xl [overflow-wrap:anywhere]">{map.event.name}</h3>
        <p className="text-sm font-bold text-cream/85">{map.config.location}</p>
        <p className="text-sm text-cream/70">{eventDay(map.event, locale)}</p>
        {!ready && <p className="text-sm text-cream/80">{t(map.status === "archive" ? "archiveHint" : "plannedHint")}</p>}
        <div className="mt-auto grid w-full gap-2 pt-2">
          {map.playHref && <Link href={map.playHref} prefetch={false} className="btn-primary min-h-11 w-full justify-center text-center">{t("play")} <span aria-hidden>→</span></Link>}
          <Link href={map.eventHref} prefetch={false} className="btn-ghost min-h-11 w-full justify-center text-center">{t(map.status === "archive" ? "review" : "eventInfo")}</Link>
        </div>
      </div>
    </article>
  );
}

export default async function WorldPage({ params }: PageProps<"/[locale]/messewelt">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await connection();
  if (!worldEnabled(process.env.RUNDGANG_TEST)) notFound();
  await ensureEventsFresh();
  const maps = await getWorldMaps();
  const t = await getTranslations("World");
  // Gibt es eine spielbare Map, startet TRACACON WORLD sofort: erst Figur, dann Map-Auswahl im Spiel.
  const game = maps.find((map) => map.playHref && map.config.renderer === "das-k");
  if (game) return (
    <section>
      <h1 className="sr-only">TRACACON WORLD</h1>
      <TourFrame title="TRACACON WORLD" backHref="/" backLabel={t("backHome")} eventId={game.event.id} locale={locale} world />
    </section>
  );
  const levels = ["available", "planned", "archive"] as const;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/" className="link inline-flex min-h-11 items-center gap-2 text-sm"><span aria-hidden>←</span> {t("backHome")}</Link>
      <header className="relative overflow-hidden rounded-2xl border-[3px] border-[#120d17] bg-[#120d17] p-5 text-[#fbf8f3] shadow-[6px_6px_0_#5ce5e9] sm:p-7">
        <p className="kicker mb-3">{t("worldLabel")}</p>
        <h1 className="font-display text-4xl leading-none text-brand sm:text-5xl">TRACACON WORLD</h1>
        <p className="mt-3 max-w-lg text-sm font-bold sm:text-base">{t("intro")}</p>
      </header>
      {maps.length === 0 && (
        <section className="card space-y-3">
          <h2 className="text-xl">{t("emptyTitle")}</h2>
          <p className="text-sm text-cream/80">{t("emptyHint")}</p>
          <Link href="/termine" className="btn-primary min-h-11">{t("events")}</Link>
        </section>
      )}
      {levels.map(status => {
        const group = maps.filter(map => map.status === status);
        if (!group.length) return null;
        return (
          <section key={status} aria-labelledby={`world-${status}`} className="space-y-3">
            <h2 id={`world-${status}`} className="text-2xl">{t(`section_${status}`)}</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {group.map(map => <MapCard key={map.config.venueId} map={map} locale={locale} featured={group.length === 1 && status === "available" && Boolean(map.config.preview)} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}
