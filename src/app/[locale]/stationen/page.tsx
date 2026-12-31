import { InlineIcon } from "@/components/area-icons";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { STATION_ERRORS } from "@/lib/stations-shared";

export async function generateMetadata({ params }: PageProps<"/[locale]/stationen">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Stations" });
  return { title: t("title"), robots: { index: false } };
}

/** Hinweis, wenn ein Stations-QR nicht (mehr) eingelöst werden kann */
export default async function StationsPage({ params, searchParams }: PageProps<"/[locale]/stationen">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const raw = (await searchParams).fehler;
  const error = (STATION_ERRORS as readonly string[]).includes(String(raw)) ? String(raw) : "generic";
  const t = await getTranslations("Stations");
  return (
    <div className="mx-auto max-w-md space-y-4">
      <div className="card space-y-2 text-center">
        <p className="text-5xl" aria-hidden><InlineIcon name="search" /></p>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p>{t(`error_${error}`)}</p>
      </div>
      <Link href="/" className="btn-primary">{t("toApp")}</Link>
    </div>
  );
}
