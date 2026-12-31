import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { GoogleAuthButton } from "@/components/google-auth-button";
import { botCheckKey } from "@/lib/bot-check";
import { googleAuthEnabled } from "@/lib/google-auth";
import { getMyProfile } from "@/lib/auth";
import { RegisterForm } from "./register-form";

export async function generateMetadata({ params }: PageProps<"/[locale]/registrieren">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Register" });
  return { title: t("title") };
}

export default async function RegisterPage({ params, searchParams }: PageProps<"/[locale]/registrieren">) {
  const { locale } = await params;
  const priceReturn = (await searchParams).weiter === "preis";
  setRequestLocale(locale);
  const profile = await getMyProfile();
  if (profile) redirect({ href: profile.nickname ? "/profil" : "/willkommen", locale });

  return <RegisterForm botKey={botCheckKey()} priceReturn={priceReturn} google={googleAuthEnabled() ? <GoogleAuthButton entry="neu" priceReturn={priceReturn} /> : undefined} />;
}
