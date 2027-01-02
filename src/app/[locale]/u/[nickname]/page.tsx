import { safeDecode } from "@/lib/safe-decode";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { isDealerProfile, parseOfferFilter, parseProfileTab, ProfileView } from "@/components/profile-view";
import { getProfilePosts } from "@/lib/feed";
import { Link, redirect } from "@/i18n/navigation";
import { getMyProfile } from "@/lib/auth";
import { getProfileBinders } from "@/lib/binders";
import { getCollectionValuation } from "@/lib/collection-value";
import { getProfileHighlights } from "@/lib/highlights";
import { parseCollectionMark } from "@/lib/binder-shared";
import { getProfileCollection, getProfileEvents, getProfileListings, getPublicProfile } from "@/lib/profiles";
import { BackTarget } from "@/components/back-target";
import { ProfileMoreMenu } from "@/components/profile-more-menu";

export async function generateMetadata({ params }: PageProps<"/[locale]/u/[nickname]">): Promise<Metadata> {
  const { nickname } = await params;
  return { title: `@${safeDecode(nickname)}` };
}

export default async function PublicProfilePage({ params, searchParams }: PageProps<"/[locale]/u/[nickname]">) {
  const { locale, nickname: raw } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const tour = typeof sp.rundgang === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(sp.rundgang)
    ? sp.rundgang : null;
  const nickname = safeDecode(raw);
  const [profile, me] = await Promise.all([getPublicProfile(nickname), getMyProfile()]);
  if (!profile) notFound();
  if (profile.is_me && !tour) {
    const query = new URLSearchParams();
    if (typeof sp.tab === "string") query.set("tab", parseProfileTab(sp.tab, isDealerProfile(profile) || me?.view === "haendler"));
    if (parseOfferFilter(sp.angebot) !== "alle") query.set("angebot", parseOfferFilter(sp.angebot));
    if (parseCollectionMark(sp.filter) !== "alle") query.set("filter", parseCollectionMark(sp.filter));
    if (typeof sp.binder === "string" && /^(ohne|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.test(sp.binder)) query.set("binder", sp.binder);
    redirect({ href: query.size ? `/profil?${query}` : "/profil", locale });
  }

  const tab = parseProfileTab(sp.tab, isDealerProfile(profile));
  const highlights = profile.can_view ? await getProfileHighlights(profile.nickname) : [];
  const [collection, binders, valuation] = tab === "sammlung" && profile.can_view
    ? await Promise.all([
        getProfileCollection(profile.nickname),
        getProfileBinders(profile.nickname),
        getCollectionValuation(profile.nickname),
      ])
    : [[], [], null];
  const listings = tab === "inserate" && profile.can_view ? await getProfileListings(profile.nickname) : [];
  const events = tab === "abzeichen" && profile.can_view ? await getProfileEvents(profile.nickname) : [];
  const posts = tab === "beitraege" && profile.can_view ? await getProfilePosts(profile.nickname) : [];
  return (
    <div className="space-y-6">
      {tour && <BackTarget href={`/termine/${tour}/rundgang`} />}
      {tour && <Link href={`/termine/${tour}/rundgang`} className="inline-flex min-h-11 items-center rounded-full border-2 border-ink bg-brand px-4 font-bold text-on-brand shadow-cta transition hover:bg-brand-light">
        {locale === "en" ? "← Back to the 3D tour" : "← Zurück in den 3D-Rundgang"}
      </Link>}
      <ProfileView profile={profile} listings={listings} collection={collection} binders={binders} collectionValuation={valuation} highlights={highlights} events={events} posts={posts} tab={tab} offerFilter={parseOfferFilter(sp.angebot)} collectionMark={parseCollectionMark(sp.filter)} collectionBinder={typeof sp.binder === "string" ? sp.binder : null} loggedIn={Boolean(me?.nickname)} basePath={`/u/${profile.nickname}`} tourReturn={tour} menu={<ProfileMoreMenu profileId={profile.id} canReport={Boolean(me?.nickname)} />} />
    </div>
  );
}
