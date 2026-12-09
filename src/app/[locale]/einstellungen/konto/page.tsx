import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireProfile } from "@/lib/auth";
import { DeleteAccountForm } from "../delete-account-form";
import { LocaleForm } from "../locale-form";
import { PasswordForm } from "../password-form";
import { SectionTitle } from "../section-title";

export async function generateMetadata({ params }: PageProps<"/[locale]/einstellungen/konto">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Settings" });
  return { title: t("sectionAccount") };
}

export default async function AccountSettingsPage({ params }: PageProps<"/[locale]/einstellungen/konto">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const profile = await requireProfile();
  const t = await getTranslations("Settings");
  return (
    <div className="space-y-5">
      <SectionTitle title={t("sectionAccount")} back={t("backToSettings")} />
      <LocaleForm locale={profile.locale} />
      <PasswordForm />
      <DeleteAccountForm />
    </div>
  );
}
