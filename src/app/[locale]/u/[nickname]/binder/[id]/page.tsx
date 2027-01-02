import { safeDecode } from "@/lib/safe-decode";
import { InlineIcon } from "@/components/area-icons";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BackLink } from "@/components/back-link";
import { BackTarget } from "@/components/back-target";
import { BinderView, type PocketCard } from "@/components/binder/binder-view";
import type { PickCard } from "@/components/binder/add-to-binder-sheet";
import { DeleteBinder } from "@/components/binder/delete-binder";
import { isDealerProfile } from "@/components/profile-view";
import { Link } from "@/i18n/navigation";
import { canUseScanner, getMyProfile, getSessionUser } from "@/lib/auth";
import { NO_BINDER } from "@/lib/binder-shared";
import { getProfileBinders } from "@/lib/binders";
import { getBinderLikes, getCardLikes } from "@/lib/card-likes";
import { getOwnerCardValueMap, type OwnerCardValueInfo } from "@/lib/collection-value";
import { ShareIcon } from "@/components/icons";
import { CardLikeButton } from "@/components/card-like-button";
import { collectionImage, UUID_PATTERN, type CollectionItem } from "@/lib/marketplace";
import { getProfileCollection, getPublicProfile } from "@/lib/profiles";

export async function generateMetadata({ params }: PageProps<"/[locale]/u/[nickname]/binder/[id]">): Promise<Metadata> {
  const { nickname } = await params;
  return { title: `@${safeDecode(nickname)}` };
}

function toPocket(i: CollectionItem, pocket: number, value?: OwnerCardValueInfo): PocketCard {
  return {
    id: i.id,
    title: i.title,
    front: collectionImage(i),
    pocket,
    quantity: i.quantity ?? 1,
    mark: i.status === "collection" ? null : i.offer,
    offer: i.offer,
    price_cents: i.price_cents,
    negotiable: i.negotiable,
    fallback_value_cents: value?.fallbackCents ?? null,
    fallback_value_source: value?.fallbackSource ?? null,
  };
}

/** Ein Binder zum Durchblättern (oder alle Karten ohne Binder) */
export default async function BinderPage({ params }: PageProps<"/[locale]/u/[nickname]/binder/[id]">) {
  const { locale, nickname: raw, id } = await params;
  setRequestLocale(locale);
  const nickname = safeDecode(raw);
  const loose = id === NO_BINDER;
  if (!loose && !UUID_PATTERN.test(id)) notFound();

  const profile = await getPublicProfile(nickname);
  if (!profile || !profile.can_view) notFound();
  const [binders, items, ownerValues] = await Promise.all([
    getProfileBinders(profile.nickname),
    getProfileCollection(profile.nickname),
    profile.is_me ? getOwnerCardValueMap(profile.nickname, loose ? null : id) : Promise.resolve(new Map<string, OwnerCardValueInfo>()),
  ]);
  const binder = loose ? null : binders.find((b) => b.id === id);
  if (!loose && !binder) notFound();

  const t = await getTranslations("Binder");
  const tC = await getTranslations("Collection");
  const tNav = await getTranslations("Nav");
  const cards = loose
    ? items
        .filter((i) => !i.binder_id)
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .map((i, n) => toPocket(i, n, ownerValues.get(i.id)))
    : items
        .filter((i) => i.binder_id === id && i.pocket !== null)
        .map((i) => toPocket(i, i.pocket!, ownerValues.get(i.id)));
  // Eigene Karten, die man in diesen Binder legen kann: ohne Binder und aus anderen Bindern
  const [likes, user, binderLikes] = await Promise.all([
    getCardLikes(cards.map((c) => c.id)),
    getSessionUser(),
    binder ? getBinderLikes([binder.id]) : Promise.resolve({} as Awaited<ReturnType<typeof getBinderLikes>>),
  ]);
  const binderLike = binder ? binderLikes[binder.id] ?? { count: 0, liked: false } : null;
  const binderName = new Map(binders.map((b) => [b.id, b.name]));
  const pickable: PickCard[] =
    profile.is_me && binder
      ? items
          .filter((i) => i.binder_id !== binder.id)
          .map((i) => ({
            id: i.id,
            title: i.title,
            front: collectionImage(i),
            binderName: i.binder_id ? binderName.get(i.binder_id) ?? null : null,
          }))
      : [];
  const profilePath = profile.is_me ? "/profil" : `/u/${profile.nickname}`;
  const dealer = isDealerProfile(profile) || (profile.is_me && (await getMyProfile())?.view === "haendler");
  const name = binder?.name ?? tC("noBinder");

  const feedT = await getTranslations("Feed");

  return (
    <div className="space-y-4">
      {/* Ohne ?tab= öffnet das Profil die Sammlung, außer bei Händlern (dort der Reiter „Händler“) */}
      <BackTarget href={`${profilePath}?tab=sammlung`} fixed={false} alias={dealer ? undefined : profilePath} />
      <BackLink fallback={`${profilePath}?tab=sammlung`} label={tNav("back")} />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-black normal-case sm:text-3xl">{name}</h1>
          <p className="text-sm text-cream/70">
            <Link href={profilePath} className="hover:underline">@{profile.nickname}</Link>
            {" · "}
            {tC("count", { count: cards.reduce((sum, card) => sum + card.quantity, 0) })}
            {!loose && ` · ${t("pocketsUsed", { count: cards.length })}`}
            {binder && binder.visibility !== "public" && <> · {binder.visibility === "private" ? <InlineIcon name="lock" /> : <InlineIcon name="team" />} {t(`visibility_${binder.visibility}`)}</>}
          </p>
          {loose && profile.is_me && <p className="hint">{t("looseHint")}</p>}
        </div>
        {/* Herz für den ganzen Binder (einzelne Karten haben ihr eigenes Herz unten rechts) */}
        {binder && binderLike && (!profile.is_me || binderLike.count > 0) && (
          <CardLikeButton
            listingId={binder.id}
            ownerId={profile.id}
            count={binderLike.count}
            liked={binderLike.liked}
            mine={profile.is_me}
            loggedIn={Boolean(user)}
            binder
          />
        )}
        {profile.is_me && (
          <div className="relative flex gap-2">
            {binder ? (
              <>
                <Link href={`/binder/${binder.id}/bearbeiten`} className="btn-ghost min-h-11">{t("binderSettings")}</Link>
                <details className="sm:relative">
                  <summary className="btn-ghost min-h-11 cursor-pointer list-none" aria-label={t("moreOptions")} title={t("moreOptions")}>•••</summary>
                  <div className="absolute left-0 top-full z-30 sm:left-auto sm:right-0 mt-2 w-[min(18rem,calc(100vw-2rem))]">
                    <DeleteBinder id={binder.id} isPublic={binder.visibility === "public"} cardCount={cards.length} />
                  </div>
                </details>
              </>
            ) : (
              <Link href="/marktplatz/neu?sammlung=1&zurueck=ohne" className="btn-primary">+ {tC("add")}</Link>
            )}
          </div>
        )}
      </header>
      {profile.is_me && binder && (
        <Link href={`/beitrag/neu?binder=${binder.id}`} className="btn-ghost inline-flex min-h-11 items-center gap-2">
          <ShareIcon className="size-5" /> {feedT("binderPostShare")}
        </Link>
      )}
      <BinderView
        cards={cards}
        color={binder?.color ?? "black"}
        effect={binder?.effect ?? "none"}
        sortable={profile.is_me && !loose}
        binderId={binder?.id}
        pickable={pickable}
        returnTo={`/u/${profile.nickname}/binder/${id}`}
        likes={likes}
        ownerId={profile.id}
        loggedIn={Boolean(user)}
        own={profile.is_me}
        binders={profile.is_me ? binders.map((b) => ({ id: b.id, name: b.name, color: b.color, visibility: b.visibility })) : undefined}
        canScan={profile.is_me && canUseScanner(await getMyProfile())}
      />
    </div>
  );
}
