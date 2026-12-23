import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { getMyBinders } from "@/lib/binders";
import { BinderPostComposer } from "./binder-composer";
import { getListing } from "@/lib/listings";
import { photoUrl,UUID_PATTERN } from "@/lib/marketplace";
import { requireProfile } from "@/lib/auth";
import { PostComposer } from "./composer";

export async function generateMetadata({ params }: PageProps<"/[locale]/beitrag/neu">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Feed" });
  return { title: t("newPost") };
}

export default async function NewPostPage({ params,searchParams }: PageProps<"/[locale]/beitrag/neu">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const profile = await requireProfile();
  const t = await getTranslations("Feed");
  const query = await searchParams;
  if (query.binder !== undefined) {
    const id = typeof query.binder === "string" && UUID_PATTERN.test(query.binder) ? query.binder : null;
    const binder = id ? (await getMyBinders()).find((b) => b.id === id) : undefined;
    if (!binder) notFound();
    return (
      <div className="mx-auto max-w-[470px] space-y-4">
        <h1 className="text-2xl font-bold">{t("binderPostTitle")}</h1>
        {binder.visibility === "private" ? (
          <section className="card space-y-3">
            <p>{t("binderPostPrivate")}</p>
            <Link href={`/binder/${binder.id}/bearbeiten`} className="btn-primary w-full">{t("binderPostSettings")}</Link>
            <Link href={`/u/${profile.nickname}/binder/${binder.id}`} className="btn-ghost w-full">{t("cancel")}</Link>
          </section>
        ) : (
          <BinderPostComposer binder={binder} userId={profile.id} privateProfile={profile.profile_visibility === "followers"} />
        )}
      </div>
    );
  }
  const source=query.karte;
  const item=typeof source==="string"&&UUID_PATTERN.test(source)?await getListing(source):null;
  // Only one's own physical image; catalog artwork is not copied into a post.
  const own=item?.is_owner && item.listing.owner_id===profile.id && ["collection","active","reserved"].includes(item.listing.status) ? item : null;
  const sourceUrl=own?.photos[0]?photoUrl(profile.id,own.photos[0]):undefined;
  return (
    <div className="mx-auto max-w-[470px] space-y-4">
      <h1 className="text-2xl font-bold">{t("newPost")}</h1>
      <PostComposer userId={profile.id} privateProfile={profile.profile_visibility === "followers"} sourceUrl={sourceUrl} initialCaption={own?.listing.title} />
    </div>
  );
}
