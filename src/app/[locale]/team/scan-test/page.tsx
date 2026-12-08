import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ScanTestLoader } from "@/components/scan/scan-test-loader";
import { requireRole } from "@/lib/auth";

export async function generateMetadata({ params }: PageProps<"/[locale]/team/scan-test">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "ScanTest" });
  return { title: t("title"), robots: { index: false } };
}

/** Testseite der eigenen Kartenerkennung (nur Team und Verwaltung) */
export default async function ScanTestPage({ params }: PageProps<"/[locale]/team/scan-test">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const profile = await requireRole("team", "admin");
  return <ScanTestLoader userId={profile.id} />;
}
