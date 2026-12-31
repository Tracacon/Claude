import { InlineIcon } from "@/components/area-icons";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { requireProfile } from "@/lib/auth";
import { getMyDealerOverview } from "@/lib/dealer-demo";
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
  const [t, dealer] = await Promise.all([getTranslations("Settings"), getMyDealerOverview(profile)]);
  return (
    <div className="space-y-5">
      <SectionTitle title={t("sectionProfile")} back={t("backToSettings")} />
      {dealer.events.length > 0 && (
        <div className="space-y-2 rounded-xl border-2 border-dashed border-brand/60 bg-brand/10 p-3.5 text-sm">
          <p className="font-bold"><InlineIcon name="shop" /> {t("dealerShopHintTitle")}</p>
          <p className="text-cream/90">{t("dealerShopHintText")}</p>
          <Link href="/haendler/profil" className="link inline-flex min-h-11 items-center font-semibold">
            {t("dealerShopHintAction")} →
          </Link>
        </div>
      )}
      <AvatarForm userId={profile.id} nickname={profile.nickname!} avatarId={profile.avatar_id} />
      <ProfileForm
        initial={{ city: profile.city ?? "", bio: profile.bio ?? "", website: profile.website ?? "", website2: profile.website2 ?? "", instagram: profile.instagram ?? "", locale: profile.locale }}
      />
    </div>
  );
}
