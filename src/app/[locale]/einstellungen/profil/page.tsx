import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireProfile } from "@/lib/auth";
import { AvatarForm } from "../avatar-form";
import { ProfileForm } from "../profile-form";
import { SectionTitle } from "../section-title";

export async function generateMetadata({ params }: PageProps<"/[locale]/einstellungen/profil">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Settings" });
  return { title: t("sectionProfile") };
}

export default async function ProfileSettingsPage({ params }: PageProps<"/[locale]/einstellungen/profil">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const profile = await requireProfile();
  const t = await getTranslations("Settings");
  return (
    <div className="space-y-5">
      <SectionTitle title={t("sectionProfile")} back={t("backToSettings")} />
      <AvatarForm userId={profile.id} nickname={profile.nickname!} avatarId={profile.avatar_id} />
      <ProfileForm
        initial={{ city: profile.city ?? "", bio: profile.bio ?? "", website: profile.website ?? "", website2: profile.website2 ?? "", instagram: profile.instagram ?? "", locale: profile.locale }}
      />
    </div>
  );
}
