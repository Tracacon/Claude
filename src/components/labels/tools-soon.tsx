import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

/** Platzhalter, solange Etiketten und Verkauf für Händler noch nicht freigeschaltet sind (statt stiller Weiterleitung). */
export async function StandToolsSoon() {
  const t = await getTranslations("Labels");
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/profil" className="link inline-flex min-h-11 items-center gap-2 text-sm">
        <span aria-hidden>←</span>
        {t("backToProfile")}
      </Link>
      <div className="card space-y-2">
        <h1 className="text-xl font-bold">{t("soonTitle")}</h1>
        <p className="text-sm text-cream/80">{t("soonText")}</p>
      </div>
    </div>
  );
}
