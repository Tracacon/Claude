import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LinkConfirm } from "./link-confirm";

export async function generateMetadata({ params }: PageProps<"/[locale]/registrieren/bestaetigen">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Register" });
  return { title: t("linkTitle"), robots: { index: false } };
}

/** Ziel des Bestätigungslinks aus der Registrierungsmail (?token_hash=…). */
export default async function ConfirmLinkPage({ params, searchParams }: PageProps<"/[locale]/registrieren/bestaetigen">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const raw = (await searchParams).token_hash;
  const hash = (Array.isArray(raw) ? raw[0] : raw) ?? "";
  return <LinkConfirm tokenHash={hash} />;
}
