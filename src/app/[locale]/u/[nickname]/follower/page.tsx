import { safeDecode } from "@/lib/safe-decode";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { FollowList } from "@/components/follow-list";
import { getMyProfile } from "@/lib/auth";
import { getFollowList, getPublicProfile } from "@/lib/profiles";

export async function generateMetadata({ params }: PageProps<"/[locale]/u/[nickname]/follower">): Promise<Metadata> {
  const { locale, nickname } = await params;
  const t = await getTranslations({ locale, namespace: "Social" });
  return { title: `@${safeDecode(nickname)} · ${t("followers")}` };
}

export default async function Page({ params }: PageProps<"/[locale]/u/[nickname]/follower">) {
  const { locale, nickname } = await params;
  setRequestLocale(locale);
  const [profile, me] = await Promise.all([getPublicProfile(safeDecode(nickname)), getMyProfile()]);
  if (!profile) notFound();
  const items = profile.can_view ? await getFollowList(profile.nickname, "followers") : [];
  return <FollowList profile={profile} kind="followers" items={items} loggedIn={Boolean(me?.nickname)} />;
}
