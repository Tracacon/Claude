import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PushSettings } from "@/components/push-settings";
import { canUseScanner, requireProfile } from "@/lib/auth";
import { getScanLearning } from "@/lib/actions/scan-learning";
import { getWebsiteSignupChoice } from "@/lib/website-community";
import { isPushConfigured } from "@/lib/push";
import { CollectionValueForm } from "../collection-value-form";
import { PresenceForm } from "../presence-form";
import { PrivacyForm } from "../privacy-form";
import { ScanLearningForm } from "../scan-learning-form";
import { WebsiteWelcomeForm } from "../website-welcome-form";
import { SectionTitle } from "../section-title";

export async function generateMetadata({ params }: PageProps<"/[locale]/einstellungen/privatsphaere">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Settings" });
  return { title: t("sectionPrivacy") };
}

export default async function PrivacySettingsPage({ params }: PageProps<"/[locale]/einstellungen/privatsphaere">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const profile = await requireProfile();
  const t = await getTranslations("Settings");
  const tP = await getTranslations("Push");
  // Schalter nur für alle, die den Scanner benutzen können (oder schon zugestimmt haben, damit sie widerrufen können)
  const [learning, websiteSignup] = await Promise.all([getScanLearning(), getWebsiteSignupChoice()]);
  return (
    <div className="space-y-5">
      <SectionTitle title={t("sectionPrivacy")} back={t("backToSettings")} />
      <p className="text-sm text-cream/70">{t("autoSaveNote")}</p>
      <PrivacyForm visibility={profile.profile_visibility} approval={profile.follow_approval} />
      <PresenceForm showOnline={profile.show_online !== false} showSignup={profile.show_signup !== false} />
      {typeof profile.show_collection_value === "boolean" && (
        <CollectionValueForm showCollectionValue={profile.show_collection_value} />
      )}
      {websiteSignup !== null && <WebsiteWelcomeForm allowed={websiteSignup} />}
      {(canUseScanner(profile) || learning === true) && <ScanLearningForm allowed={learning === true} />}
      <section className="card space-y-3">
        <div>
          <h2 className="font-semibold">{tP("settingsTitle")}</h2>
          <p className="text-sm text-cream/70">{tP("settingsText")}</p>
        </div>
        <PushSettings available={isPushConfigured()} />
      </section>
    </div>
  );
}
