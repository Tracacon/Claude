import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { GoogleAuthButton } from "@/components/google-auth-button";
import { botCheckKey } from "@/lib/bot-check";
import { googleAuthEnabled } from "@/lib/google-auth";
import { getMyProfile } from "@/lib/auth";
import { LoginForm } from "./login-form";

export async function generateMetadata({ params }: PageProps<"/[locale]/anmelden">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Login" });
  return { title: t("title") };
}

export default async function LoginPage({ params, searchParams }: PageProps<"/[locale]/anmelden">) {
  const { locale } = await params;
  const sp = await searchParams;
  const checkin = sp.checkin === "1";
  // Kommt von einer Messe-Station (QR) oder aus dem Messepass: danach geht es automatisch weiter
  const station = sp.station === "1";
  const weiter = sp.weiter === "preis" || sp.weiter === "messepass" ? sp.weiter : null;
  setRequestLocale(locale);
  const profile = await getMyProfile();
  if (profile) redirect({ href: profile.nickname ? "/profil" : "/willkommen", locale });

  const google = googleAuthEnabled() ? <GoogleAuthButton failed={sp.google === "fehler" || sp.google === "browser"} priceReturn={weiter === "preis"} /> : undefined;
  if (!checkin && !station && !weiter) return <LoginForm botKey={botCheckKey()} google={google} />;
  const t = await getTranslations("Events");
  const tS = await getTranslations("Stations");
  const hint = checkin ? t("checkinLoginHint") : station ? tS("loginHintStation") : weiter === "preis" ? tS("loginHintPrice") : tS("loginHintPass");
  return <LoginForm botKey={botCheckKey()} google={google} priceReturn={weiter === "preis"} hint={hint} guestSearch={weiter === "preis" && !checkin && !station} />;
}
