import { MessepassEntryCard } from "@/components/event-pass/entry-card";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { connection } from "next/server";
import { DealerEntry } from "@/components/dealer-entry";
import { FeedList } from "@/components/feed/feed-list";
import { NewMembersBar } from "@/components/feed/new-members-bar";
import { EventStrip } from "@/components/feed/event-strip";
import { OnlineStrip } from "@/components/feed/online-strip";
import { PushSettings } from "@/components/push-settings";
import { Link } from "@/i18n/navigation";
import { getMyProfile } from "@/lib/auth";
import { guestScansLeft } from "@/lib/guest-scan";
import { CalendarIcon, MarketIcon, ScanIcon } from "@/components/icons";
import { isSupabaseConfigured } from "@/lib/env";
import { linkedVisitEvent } from "@/lib/event-pass/physical-visit";
import { ensureEventsFresh, getEvents } from "@/lib/events";
import { FEED_PAGE, getFeed } from "@/lib/feed";
import { ensureInstagramFresh } from "@/lib/instagram";
import { getNewMembers, getOnlineContacts } from "@/lib/notifications";
import { WorldPreview } from "@/components/world/world-preview";
import { getWorldMaps } from "@/lib/world-maps-data";
import { isPushConfigured } from "@/lib/push";

/** Startseite = Feed wie bei Instagram */
export default async function FeedPage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await connection();
  const t = await getTranslations("Feed");
  const tHome = await getTranslations("Home");
  const configured = isSupabaseConfigured();
  await Promise.all([ensureEventsFresh(), ensureInstagramFresh()]);
  const [profile, events, items, newMembers, visitEventId, worldMaps] = await Promise.all([
    getMyProfile(), getEvents(false, 12), getFeed(), getNewMembers(8), linkedVisitEvent().catch(() => null), getWorldMaps(),
  ]);
  const visitEvent = events.find(event => event.id === visitEventId);
  const loggedIn = Boolean(profile?.nickname);
  const guestLeft = profile ? null : await guestScansLeft().catch(() => null);
  const publicWorld = worldMaps.find(map => map.status === "available");
  const online = loggedIn ? await getOnlineContacts() : [];
  const viewer = `${profile?.id ?? ""}:${profile?.role ?? ""}`;
  const isTeam = profile?.role === "team" || profile?.role === "admin";

  return (
    <div className="mx-auto max-w-[470px] space-y-5">
      <h1 className="sr-only">{t("title")}</h1>
      {visitEvent && <MessepassEntryCard eventName={visitEvent.name} />}

      {!profile && (
        <section data-testid="guest-start" className="space-y-3" aria-labelledby="guest-start-title">
          <div className="kritzel-hero relative isolate overflow-hidden rounded-2xl border-[3px] border-[#120d17] p-4 text-[#120d17] shadow-[5px_5px_0_#120d17]">
            <span aria-hidden className="absolute -bottom-12 -right-7 size-32 rounded-full border-[3px] border-[#120d17] bg-sun" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/tracacon-axolotl.webp" alt="" aria-hidden width={260} height={345} className="pointer-events-none absolute -bottom-4 right-0 w-24 select-none" />
            <div className="relative pr-20">
              <p className="kicker text-xs">TRACACON APP</p>
              <h2 id="guest-start-title" className="mt-1 font-display text-3xl font-extrabold uppercase leading-none">{tHome("guestTitle")}</h2>
              <p className="mt-1 text-sm font-bold">{tHome("guestSubtitle")}</p>
            </div>
          </div>
          <div className="grid gap-2" aria-label={tHome("guestActions")}>
            <Link href="/scannen/einstieg" className="flex min-h-[66px] items-center gap-3 rounded-xl border-[3px] border-[#120d17] bg-brand px-3 py-2 text-[#120d17] shadow-[3px_3px_0_#120d17]" data-testid="guest-scan-entry">
              <ScanIcon className="size-8 shrink-0" /><span className="min-w-0 flex-1"><span className="block font-display text-[1.4rem] font-extrabold leading-tight">{tHome("guestScan")}</span><span className="block text-xs font-bold">{guestLeft !== null && guestLeft > 0 ? tHome("guestScanLeft", { count: guestLeft }) : guestLeft === 0 ? tHome("guestScanEmpty") : tHome("guestScanInfo")}</span></span><span aria-hidden className="text-xl">→</span>
            </Link>
            <Link href={publicWorld?.eventHref ?? "/termine"} className="card flex min-h-14 items-center gap-3 p-3" data-testid="guest-event-entry">
              <CalendarIcon className="size-7 shrink-0 text-brand-ink" /><span className="flex-1"><span className="block font-bold">{tHome("guestEvent")}</span><span className="text-xs text-cream/75">{publicWorld ? tHome("guestEventHint3d") : tHome("guestEventHint")}</span></span><span aria-hidden>→</span>
            </Link>
            <Link href="/marktplatz" className="card flex min-h-14 items-center gap-3 p-3" data-testid="guest-market-entry">
              <MarketIcon className="size-7 shrink-0 text-brand-ink" /><span className="flex-1"><span className="block font-bold">{tHome("guestMarket")}</span><span className="text-xs text-cream/75">{tHome("guestMarketHint")}</span></span><span aria-hidden>→</span>
            </Link>
            <DealerEntry />
          </div>
          <div className="rounded-xl border border-line bg-night-2 p-3 text-sm">
            <p className="font-bold">{tHome("guestAccountTitle")}</p>
            <p className="mt-1 text-xs text-cream/80">{tHome("guestAccountHint")}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Link href="/registrieren" prefetch={false} className="btn btn-ghost min-h-11 flex-1 text-center">{tHome("guestRegister")}</Link>
              <Link href="/anmelden" prefetch={false} className="link inline-flex min-h-11 items-center px-2 text-sm">{tHome("guestLogin")}</Link>
            </div>
          </div>
        </section>
      )}
      {profile && !profile.nickname && (
        <Link href="/willkommen" className="card block text-sm text-brand-ink">{tHome("ctaProfile")} →</Link>
      )}

      {worldMaps.length > 0 && events.length > 0 && <EventStrip events={events} locale={locale} allLabel={t("allEvents")} />}

      {profile && <DealerEntry />}

      <WorldPreview maps={worldMaps} locale={locale} />

      <NewMembersBar people={newMembers} loggedIn={loggedIn} />

      {loggedIn && <PushSettings available={isPushConfigured()} compact dismissible />}

      {worldMaps.length === 0 && events.length > 0 && <EventStrip events={events} locale={locale} allLabel={t("allEvents")} />}

      <OnlineStrip people={online} />

      {items.length === 0 ? (
        <section className="card space-y-3 text-center">
          <p className="font-display text-2xl font-extrabold">{t("emptyTitle")}</p>
          <p className="text-sm text-cream/70">{t("emptyText")}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/suche" className="btn-ghost">{t("findPeople")}</Link>
            {loggedIn && <Link href="/beitrag/neu" className="btn-primary">{t("firstPost")}</Link>}
          </div>
        </section>
      ) : (
        <div className="-mx-4 sm:mx-0">
          <FeedList key={viewer} initial={items} viewer={viewer} loggedIn={loggedIn} isTeam={isTeam} pageSize={FEED_PAGE} />
        </div>
      )}

      {!configured && <p className="card border-brand/40 text-sm text-brand-ink">{tHome("notConfigured")}</p>}
    </div>
  );
}
