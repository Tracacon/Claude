"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

/** Konto anlegen und danach direkt zurück in den Preis-Check (Ziel merkt sich der Server) */
export const guestAccountHref = (locale: string, kind: "neu" | "login") => `/${locale}/messepass/preis?konto=${kind}`;

/** Gratis-Scans verbraucht (oder heute zu viel los): Konto anlegen und weiterscannen */
export function GuestWall({ busy = false }: { busy?: boolean }) {
  const t = useTranslations("GuestScan");
  const locale = useLocale();
  return (
    <section className="card mx-auto max-w-lg space-y-4" aria-labelledby="guest-wall-title" data-testid="guest-wall">
      <h1 id="guest-wall-title" className="text-2xl font-bold">{t(busy ? "busyTitle" : "wallTitle")}</h1>
      <p>{t(busy ? "busyText" : "wallText")}</p>
      <p className="text-sm text-cream/75">{t("accountAge")}</p>
      <ul className="list-disc space-y-1 pl-5 text-sm text-cream/85">
        <li>{t("benefitScans")}</li>
        <li>{t("benefitCollection")}</li>
        <li>{t("benefitTrade")}</li>
      </ul>
      <div className="grid gap-2">
        <a href={guestAccountHref(locale, "neu")} className="btn btn-primary min-h-11 w-full justify-center text-center">{t("create")}</a>
        <a href={guestAccountHref(locale, "login")} className="btn btn-ghost min-h-11 w-full justify-center text-center">{t("login")}</a>
        <Link href="/marktplatz" className="link inline-flex min-h-11 items-center justify-center text-sm">{t("search")}</Link>
      </div>
    </section>
  );
}

/** Kleiner Hinweis im Ergebnis: So viele Gratis-Scans sind noch übrig */
export function GuestCounter({ left, messe = false }: { left: number; messe?: boolean }) {
  const t = useTranslations("GuestScan");
  const locale = useLocale();
  return (
    <div className="rounded-xl border-2 border-brand bg-brand/10 p-3 text-sm" data-testid="guest-counter">
      <p className="font-bold">{t(messe ? "messeLeft" : "left", { count: left })}</p>
      {!messe && <><p>{t("counterHint")}</p>
      <a href={guestAccountHref(locale, "neu")} className="link inline-flex min-h-11 items-center">{t("create")}</a></>}
    </div>
  );
}
