import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link,redirect } from "@/i18n/navigation";
import { getMyProfile } from "@/lib/auth";
import { botCheckKey } from "@/lib/bot-check";
import { portalMode, websiteAccount } from "@/lib/dealer-portal";
import { PortalCode } from "./form";

export const metadata = { robots:{index:false} };

export default async function PortalAccess({params,searchParams}:PageProps<"/[locale]/haendler/zugang">) {
  const {locale} = await params;
  setRequestLocale(locale);
  const me = await getMyProfile();
  if (portalMode() !== "active" || me) return redirect({href:me && !me.nickname ? "/willkommen" : "/haendler",locale});
  const t = await getTranslations("DealerPortal");
  return <section className="mx-auto max-w-md space-y-4">
    <p className="kicker">{t("area")}</p>
    <h1 className="text-3xl">{t("title")}</h1>
    {(await searchParams).fehler === "1" && <p role="alert">{t("fallback")}</p>}
    <PortalCode botKey={botCheckKey()}/>
    <p><a className="link" href={`/${locale}/weiter/haendler`}>{t("member")}</a></p>
    <p><a className="link" href={websiteAccount}>{t("website")}</a></p>
    <p className="text-sm">{t("privacy")} <Link href="/datenschutz" className="link">{t("privacyLabel")}</Link></p>
  </section>;
}
