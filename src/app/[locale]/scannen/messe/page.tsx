import type { Metadata } from "next";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { ScanModeLoader } from "@/components/scan/scan-mode-loader";
import { messeScanLeft } from "@/lib/messe-scan";
import { Link } from "@/i18n/navigation";

export const metadata: Metadata = { robots: { index: false, follow: false } };
export default async function MesseScanPage({ params }: PageProps<"/[locale]/scannen/messe">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [left, t] = await Promise.all([messeScanLeft().catch(() => null), getTranslations("GuestScan")]);
  const privacy = <Link href="/datenschutz" className="link" data-testid="messe-privacy">{t("messePrivacy")}</Link>;
  if (left === null) {
    return <section className="card mx-auto max-w-lg space-y-4">
      <h1 className="text-xl font-bold">{t("messeTitle")}</h1>
      <p>{t("messeClosed")}</p>
      <Link href="/scannen/einstieg" className="btn-primary w-full">{t("start")}</Link>
      <p className="text-center text-xs text-cream/70">{privacy}</p>
    </section>;
  }
  return <>
    <ScanModeLoader guest messe userId="" privateProfile={false} mode="price" startIntro binders={[]} binder={null} pocket={null} occupied={{}} left={left} learning={false} handHref="/marktplatz" />
    <p className="mt-4 text-center text-xs text-cream/70">{privacy}</p>
  </>;
}
