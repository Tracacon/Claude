import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getMyProfile, requireUser } from "@/lib/auth";
import { OnboardingForm } from "./onboarding-form";
import { createClient } from "@/lib/supabase/server";
import { portalOnboarding } from "@/lib/dealer-portal-server";
import { BrandText } from "@/components/brand-text";

export async function generateMetadata({ params }: PageProps<"/[locale]/willkommen">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Onboarding" });
  return { title: t("title") };
}

export default async function OnboardingPage({ params }: PageProps<"/[locale]/willkommen">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireUser();
  const profile = await getMyProfile();
  if (profile?.nickname) redirect({ href: "/profil", locale });

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const google = data.user?.app_metadata.provider === "google";
  const portal = await portalOnboarding(data.user);
  const tp = await getTranslations("DealerPortal");
  const t = await getTranslations("Onboarding");
  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="text-2xl font-bold"><BrandText text={t("title")} /></h1>
      <p className="text-cream/80">{portal ? tp("first") : t(google ? "introGoogle" : "intro")}</p>
      {!portal && <p className="text-sm text-cream/70">{t("roleNote")}</p>}
      <OnboardingForm requirePassword={!google && !portal} />
    </div>
  );
}
