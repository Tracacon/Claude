import { setRequestLocale } from "next-intl/server";
import { getMyProfile } from "@/lib/auth";
import { getEvent } from "@/lib/events";
import { NYCS_CATERING_EVENT, nycsPublicMenu } from "@/lib/catering-preview";
import { CateringMenuPreview } from "@/components/catering-preview";
import { Catering } from "@/components/catering";
export const metadata = { title: "Stand-Catering", robots: { index: false } };
export default async function Page({ params }: PageProps<"/[locale]/haendler/catering">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [profile,event]=await Promise.all([getMyProfile(),getEvent(NYCS_CATERING_EVENT)]);
  const preview=event?.published ? nycsPublicMenu(event.details?.description) : [];
  if(!profile?.nickname)return <CateringMenuPreview locale={locale} groups={preview} account={Boolean(profile)}/>;
  return <Catering locale={locale} staff={false} admin={false} preview={preview} />;
}
