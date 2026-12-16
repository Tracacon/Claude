import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Avatar } from "@/components/avatar";
import { AreaHeader, AreaLinkGroup, type AreaLink } from "@/components/area-navigation";
import { getSessionUser, requireProfile } from "@/lib/auth";

export async function generateMetadata({ params }: PageProps<"/[locale]/einstellungen">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Settings" });
  return { title: t("title") };
}

/** Einstellungen: Übersicht mit drei kurzen Bereichen statt einer langen Seite. */
export default async function SettingsPage({ params }: PageProps<"/[locale]/einstellungen">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const profile = await requireProfile();
  const user = await getSessionUser();
  const t = await getTranslations("Settings");

  const sections: AreaLink[] = [
    { href: "/einstellungen/profil", icon: "person", label: t("sectionProfile"), hint: t("sectionProfileHint") },
    { href: "/einstellungen/privatsphaere", icon: "lock", label: t("sectionPrivacy"), hint: t("sectionPrivacyHint") },
    { href: "/einstellungen/konto", icon: "sliders", label: t("sectionAccount"), hint: t("sectionAccountHint") },
  ];

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <AreaHeader title={t("title")}>
        <div className="flex items-center gap-3">
          <Avatar userId={profile.id} avatarId={profile.avatar_id} nickname={profile.nickname!} size="md" />
          <div className="min-w-0">
            <p className="truncate font-extrabold">@{profile.nickname}</p>
            <p className="break-all text-sm text-cream/75">{user?.email}</p>
          </div>
        </div>
      </AreaHeader>
      <AreaLinkGroup items={sections} />
    </div>
  );
}
