import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import QRCode from "qrcode";
import { requireRole } from "@/lib/auth";
import { Link } from "@/i18n/navigation";
import { AreaHeader } from "@/components/area-navigation";
import { ScanPlaceDemo, ScanPlaceMonitor } from "@/components/entry/scan-place-demo";
import { DEMO_PREFIX, DEMO_TICKETS } from "@/lib/self-check-in-demo";

export const metadata: Metadata = { robots: { index: false, follow: false } };
export default async function ScanPlacePage({ params, searchParams }: PageProps<"/[locale]/team/einlass/scanplatz">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole("team", "admin");
  const t = await getTranslations("SelfCheckIn");
  const query = await searchParams;
  if (typeof query.monitor === "string" && /^[a-f0-9-]{36}$/.test(query.monitor)) {
    return <ScanPlaceMonitor session={query.monitor} />;
  }
  const tickets = await Promise.all(DEMO_TICKETS.map(async ticket => ({
    ...ticket, image: await QRCode.toDataURL(DEMO_PREFIX + ticket.id, { width: 220, margin: 3 }),
  })));
  return <div className="mx-auto max-w-5xl space-y-4">
    <Link href="/team/einlass" className="link inline-flex min-h-11 items-center gap-2 text-sm"><span aria-hidden>←</span>{t("back")}</Link>
    <AreaHeader title={t("title")} intro={t("intro")} eyebrow={t("badge")} />
    <ScanPlaceDemo tickets={tickets} />
  </div>;
}
