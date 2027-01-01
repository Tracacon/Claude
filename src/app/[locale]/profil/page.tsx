import { InlineIcon } from "@/components/area-icons";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { isDealerProfile, parseOfferFilter, parseProfileTab, ProfileView } from "@/components/profile-view";
import { UserMenu } from "@/components/user-menu";
import { getProfilePosts } from "@/lib/feed";
import { requireProfile } from "@/lib/auth";
import { getProfileBinders } from "@/lib/binders";
import { getCollectionValuation } from "@/lib/collection-value";
import { getProfileHighlights } from "@/lib/highlights";
import { parseCollectionMark } from "@/lib/binder-shared";
import { getProfileCollection, getProfileEvents, getProfileListings, getPublicProfile } from "@/lib/profiles";
import { Link } from "@/i18n/navigation";
import { getMyRoleRequest } from "@/lib/roles";
import { getUserMenu } from "@/lib/user-menu-data";

export async function generateMetadata({ params }: PageProps<"/[locale]/profil">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Profile" });
  return { title: t("title") };
}

/** Eigenes Profil, so wie andere es sehen (Bearbeiten über /einstellungen). */
export default async function MyProfilePage({ params, searchParams }: PageProps<"/[locale]/profil">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await requireProfile();
  const sp = await searchParams;
  const profile = await getPublicProfile(me.nickname!);
  if (!profile) notFound();
  const tab = parseProfileTab(sp.tab, isDealerProfile(profile) || me.view === "haendler");
  const highlights = true ? await getProfileHighlights(me.nickname!) : [];
  const [collection, binders, valuation] = tab === "sammlung"
    ? await Promise.all([
        getProfileCollection(me.nickname!),
        getProfileBinders(me.nickname!),
        getCollectionValuation(me.nickname!),
      ])
    : [[], [], null];
  const listings = tab === "inserate" ? await getProfileListings(me.nickname!) : [];
  const events = tab === "abzeichen" ? await getProfileEvents(me.nickname!) : [];
  const posts = tab === "beitraege" ? await getProfilePosts(me.nickname!) : [];
  const { menu } = await getUserMenu();
  const roleRequest = await getMyRoleRequest();
  const tRole = await getTranslations("RoleChoice");
  return (
    <div className="space-y-1">
      {roleRequest === null && me.role === "member" && !me.view && !isDealerProfile(profile) && (
        <Link href="/rolle" className="card mb-2 block border-brand/50 bg-brand/10 text-sm font-semibold"><InlineIcon name="tag" /> {tRole("banner")}</Link>
      )}
      {isDealerProfile(profile) && <Link href="/haendler/catering" className="card block mb-2 font-semibold">{locale === "de" ? "Stand-Catering" : "Stand catering"} →</Link>}
      <ProfileView profile={profile} listings={listings} collection={collection} binders={binders} collectionValuation={valuation} highlights={highlights} events={events} posts={posts} tab={tab} offerFilter={parseOfferFilter(sp.angebot)} collectionMark={parseCollectionMark(sp.filter)} collectionBinder={typeof sp.binder === "string" ? sp.binder : null} loggedIn basePath="/profil" menu={menu ? <span className="md:hidden"><UserMenu data={menu} variant="sheet" /></span> : undefined} />
    </div>
  );
}
