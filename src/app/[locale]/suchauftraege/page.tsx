import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { PushSettings } from "@/components/push-settings";
import { DeleteSavedSearchButton } from "@/components/saved-search-button";
import { Link } from "@/i18n/navigation";
import { requireProfile } from "@/lib/auth";
import { isPushConfigured } from "@/lib/push";
import { MAX_SAVED_SEARCHES, getMySavedSearches, searchQuery } from "@/lib/saved-searches";

export async function generateMetadata({ params }: PageProps<"/[locale]/suchauftraege">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "SavedSearch" });
  return { title: t("title") };
}

/** Meine Suchaufträge: ansehen, im Marktplatz öffnen, löschen. */
export default async function SavedSearchesPage({ params }: PageProps<"/[locale]/suchauftraege">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireProfile();
  const items = await getMySavedSearches();
  const t = await getTranslations("SavedSearch");
  const tTcg = await getTranslations("Tcg");
  const tKind = await getTranslations("Kind");
  const tOffer = await getTranslations("Offer");
  const format = await getFormatter();

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-cream/70">{t("intro")}</p>
      </div>

      <PushSettings available={isPushConfigured()} compact />

      {items.length === 0 ? (
        <div className="card space-y-2 text-center">
          <p className="font-display text-lg font-semibold">{t("emptyTitle")}</p>
          <p className="text-sm text-cream/70">{t("emptyText")}</p>
          <Link href="/marktplatz" className="btn-primary mt-2 inline-flex">{t("toMarket")}</Link>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-tint/10 overflow-hidden rounded-2xl border-[3px] border-ink bg-night-2 shadow-pop">
            {items.map((s) => {
              const filters = [
                s.tcg ? tTcg(s.tcg) : null,
                s.kind ? tKind(s.kind) : null,
                s.offer ? tOffer(s.offer) : null,
                s.max_cents !== null ? t("maxPrice", { price: format.number(s.max_cents / 100, { style: "currency", currency: "EUR" }) }) : null,
              ].filter(Boolean);
              return (
                <li key={s.id} className="flex items-center gap-3 p-3">
                  <Link href={{ pathname: "/marktplatz", query: searchQuery(s) }} className="min-w-0 flex-1">
                    <p className="truncate font-semibold">🔔 „{s.query}“</p>
                    {filters.length > 0 && <p className="truncate text-xs text-cream/60">{filters.join(" · ")}</p>}
                    <p className="text-xs text-cream/60">{t("matches", { count: s.match_count })}</p>
                  </Link>
                  <DeleteSavedSearchButton id={s.id} query={s.query} />
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-cream/60">{t("limit", { count: items.length, max: MAX_SAVED_SEARCHES })}</p>
        </>
      )}
    </div>
  );
}
