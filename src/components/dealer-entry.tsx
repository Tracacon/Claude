import { useTranslations } from "next-intl";
import { AreaIcon } from "@/components/area-icons";
import { Link } from "@/i18n/navigation";

/** Einstieg zum Händlerbereich auf der Startseite: Messen, freie Tische und das eigene Händlerprofil. */
export function DealerEntry() {
  const t = useTranslations("Home");
  return (
    <Link href="/haendler?weitere=1" className="card flex min-h-14 items-center gap-3 p-3" data-testid="dealer-entry">
      <AreaIcon name="shop" className="size-7 shrink-0 text-brand-ink" />
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{t("dealerEntry")}</span>
        <span className="block text-xs text-cream/75">{t("dealerEntryHint")}</span>
      </span>
      <span aria-hidden>→</span>
    </Link>
  );
}

/** Hinweis über den Formularen zum Anmelden und Registrieren */
export function DealerHint() {
  const t = useTranslations("Login");
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
      <span className="text-cream/80">{t("dealerQuestion")}</span>
      <Link href="/haendler" className="link inline-flex min-h-11 items-center font-semibold">{t("dealerLink")}</Link>
    </div>
  );
}
