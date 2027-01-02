import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ScanModeLoader } from "@/components/scan/scan-mode-loader";
import { allRows } from "@/lib/all-rows";
import { canUseScanner, requireProfile, usesScanCredit } from "@/lib/auth";
import { redirect } from "@/i18n/navigation";
import { getScansLeft } from "@/lib/actions/cards";
import { getScanLearning } from "@/lib/actions/scan-learning";
import { getMyBinders } from "@/lib/binders";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata({ params, searchParams }: PageProps<"/[locale]/scannen">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "ScanMode" });
  const price = (await searchParams).modus === "preis";
  return { title: price ? t("priceTitle") : t("title"), robots: { index: false } };
}

/** Scan-Modus: Karten laufend scannen, eine ganze Binder-Seite oder nur Preise nachschauen (Preis-Check) */
export default async function ScanPage({ params, searchParams }: PageProps<"/[locale]/scannen">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const profile = await requireProfile();
  const sp = await searchParams;
  // Scanner für alle Mitglieder; ist der Notschalter an (SCANNER_FUER_ALLE=0), tragen Mitglieder Karten von Hand ein
  if (!canUseScanner(profile)) {
    if (sp.modus === "preis") redirect({ href: "/suche", locale });
    const hand = new URLSearchParams({ hand: "1", sammlung: "1" });
    if (typeof sp.binder === "string") hand.set("binder", sp.binder);
    if (typeof sp.fach === "string") hand.set("fach", sp.fach);
    redirect({ href: `/marktplatz/neu?${hand.toString()}`, locale });
  }
  const supabase = await createClient();
  const [binders, left, learning, pockets] = await Promise.all([
    getMyBinders(),
    getScansLeft(),
    getScanLearning(),
    allRows<{ binder_id: string; pocket: number }>((from, to) => supabase.from("listings").select("binder_id, pocket").eq("owner_id", profile.id).not("binder_id", "is", null).not("pocket", "is", null).order("id").range(from, to)),
  ]);
  // Fehlt die Belegung, sagt der Scanner das, statt alle Seiten als leer anzubieten
  if (pockets.error) console.error("binder pockets", pockets.error.message);
  const occupied: Record<string, number[]> | null = pockets.error ? null : {};
  if (occupied) for (const r of pockets.data ?? []) (occupied[r.binder_id] ??= []).push(r.pocket);

  const binder = binders.find((b) => b.id === sp.binder)?.id ?? null;
  const fach = binder && typeof sp.fach === "string" && /^\d{1,4}$/.test(sp.fach) ? Number(sp.fach) : null;
  const mode = sp.modus === "seite" ? "page" : sp.modus === "preis" ? "price" : "cards";
  const hand = new URLSearchParams({ hand: "1", sammlung: "1" });
  if (binder) hand.set("binder", binder);
  if (fach !== null) hand.set("fach", String(fach));

  return (
    <ScanModeLoader
      key={mode + profile.id + (sp.einstieg === "1" ? ":intro" : "")}
      userId={profile.id}
      privateProfile={profile.profile_visibility === "followers"}
      mode={mode}
      startIntro={sp.einstieg === "1"}
      binders={binders}
      binder={binder}
      pocket={fach}
      occupied={occupied}
      left={left}
      credit={usesScanCredit(profile)}
      learning={learning}
      handHref={`/marktplatz/neu?${hand.toString()}`}
    />
  );
}
