import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireRole } from "@/lib/auth";
import { getEvent } from "@/lib/events";
import { Link } from "@/i18n/navigation";
import { WifiAdmin } from "./wifi-admin";

export default async function WifiAdminPage({params}: PageProps<"/[locale]/team/termine/[id]/wlan">) {
  const {id,locale}=await params;
  setRequestLocale(locale);
  await requireRole("admin");
  const e=await getEvent(id);
  if (!e) notFound();
  const t=await getTranslations("EventWifi");
  return <div className="space-y-4">
    <Link href="/team/termine" className="link inline-flex min-h-11 items-center">← {t("back")}</Link>
    <h1 className="text-2xl font-bold">{t("manage")}</h1>
    <p>{e.name}</p>
    <WifiAdmin eventId={id} start={e.starts_at} end={e.ends_at}/>
  </div>;
}
