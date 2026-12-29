import type { Metadata } from "next";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { ScanModeLoader } from "@/components/scan/scan-mode-loader";
import { messeScanLeft } from "@/lib/messe-scan";
import { Link } from "@/i18n/navigation";

export const metadata: Metadata = { robots: { index: false, follow: false } };
export default async function MesseScanPage({ params }: PageProps<"/[locale]/scannen/messe">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const left = await messeScanLeft().catch(() => null);
  if (left === null) {
    const t = await getTranslations("GuestScan");
    return <section className="card mx-auto max-w-lg space-y-4">
      <h1 className="text-xl font-bold">{t("messeTitle")}</h1>
      <p>{t("messeClosed")}</p>
      <Link href="/scannen/einstieg" className="btn-primary w-full">{t("start")}</Link>
    </section>;
  }
  return <ScanModeLoader guest messe userId="" privateProfile={false} mode="price" startIntro binders={[]} binder={null} pocket={null} occupied={{}} left={left} learning={false} handHref="/marktplatz" />;
}
