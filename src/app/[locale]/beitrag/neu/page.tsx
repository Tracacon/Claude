import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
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
  const source=(await searchParams).karte;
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
