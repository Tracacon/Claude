import { setRequestLocale } from "next-intl/server";
import { requireProfile } from "@/lib/auth";
import { Catering } from "@/components/catering";
export const metadata = { title: "Stand-Catering", robots: { index: false } };
export default async function Page({ params }: PageProps<"/[locale]/haendler/catering">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireProfile();
  return <Catering locale={locale} staff={false} admin={false} />;
}
