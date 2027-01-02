import { AreaHeader } from "@/components/area-navigation";
import { AreaIcon } from "@/components/area-icons";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { connection } from "next/server";
import { ListingCard } from "@/components/listing-card";
import { SavedSearchButton } from "@/components/saved-search-button";
import { Link, redirect } from "@/i18n/navigation";
import { getMyProfile } from "@/lib/auth";
import { getCardLikes } from "@/lib/card-likes";
import { isSupabaseConfigured } from "@/lib/env";
import { KINDS, OFFERS, PAGE_SIZE, SORTS, TCGS, parseEuroToCents, type ListingSummary } from "@/lib/marketplace";
import { getMySavedSearches, sameSearch } from "@/lib/saved-searches";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata({ params }: PageProps<"/[locale]/marktplatz">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Market" });
  return { title: t("title"), description: t("intro") };
}

/** Schnellfilter „bis … €“ */
const QUICK_MAX = [10, 50, 100] as const;

/** Antippbarer Filter; aktiv = farbig hinterlegt */
function Chip({ href, on, children }: { href: { pathname: "/marktplatz"; query: Record<string, string> }; on: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={on ? "true" : undefined}
      className={`inline-flex min-h-9 items-center rounded-full border-2 px-3.5 text-sm font-bold ${on ? "border-ink bg-brand text-on-brand" : "border-line bg-night-2 text-cream/85"}`}
    >
      {on && <span aria-hidden className="mr-1">✓</span>}
      {children}
    </Link>
  );
}

const pick = <T extends string>(list: readonly T[], v: unknown): T | null =>
  typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : null;

export default async function MarketPage({ params, searchParams }: PageProps<"/[locale]/marktplatz">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await connection();
  const sp = await searchParams;
  const t = await getTranslations("Market");
  const tTcg = await getTranslations("Tcg");
  const tKind = await getTranslations("Kind");
  const tOffer = await getTranslations("Offer");

  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  const tcg = pick(TCGS, sp.spiel);
  const kind = pick(KINDS, sp.art);
  const offer = pick(OFFERS, sp.angebot);
  const sort = pick(SORTS, sp.sort) ?? "newest";
  const minRaw = typeof sp.preis_min === "string" ? sp.preis_min : "";
  const maxRaw = typeof sp.preis_max === "string" ? sp.preis_max : "";
  const min = parseEuroToCents(minRaw);
  const max = parseEuroToCents(maxRaw);
  const page = Math.max(1, Number.parseInt(typeof sp.seite === "string" ? sp.seite : "1", 10) || 1);

  let items: ListingSummary[] = [];
  let pastEnd = false;
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("search_listings", {
      p_query: q || null,
      p_tcg: tcg,
      p_kind: kind,
      p_offer: offer,
      p_min_cents: min !== null && !Number.isNaN(min) ? min : null,
      p_max_cents: max !== null && !Number.isNaN(max) ? max : null,
      p_sort: sort,
      p_limit: PAGE_SIZE,
      p_offset: (page - 1) * PAGE_SIZE,
    });
    if (error) console.error("search_listings", error.message);
    items = (data ?? []) as ListingSummary[];
    pastEnd = !error && page > 1 && items.length === 0;
  }
  const total = items[0] ? Number(items[0].total_count) : 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered = Boolean(q || tcg || kind || offer || minRaw || maxRaw);

  // Suchauftrag: ab 2 Zeichen Suchbegriff anbieten
  const qTrim = q.trim();
  const maxCents = max !== null && !Number.isNaN(max) ? max : null;
  // Ein Sammelabruf für alle sichtbaren Kacheln, kein RPC für jedes Inserat.
  const [profile, likes] = isSupabaseConfigured()
    ? await Promise.all([getMyProfile(), getCardLikes(items.map((item) => item.id))])
    : [null, {} as Awaited<ReturnType<typeof getCardLikes>>];
  const viewerId = profile?.nickname ? profile.id : null;
  const loggedIn = Boolean(viewerId);
  const searchActive = loggedIn && qTrim.length >= 2
    ? (await getMySavedSearches()).some((s) => sameSearch(s, { query: qTrim, tcg, kind, offer, max_cents: maxCents }))
    : false;

  /** Adresse mit geänderten Filtern (null = Filter entfernen), zurück auf Seite 1 */
  const link = (change: Partial<Record<"spiel" | "angebot" | "preis_max", string | null>>) => {
    const next: Record<string, string> = { ...query(1) };
    for (const [k, v] of Object.entries(change)) {
      if (v) next[k] = v;
      else delete next[k];
    }
    return { pathname: "/marktplatz" as const, query: next };
  };

  const query = (p: number) => ({
    ...(q ? { q } : {}),
    ...(tcg ? { spiel: tcg } : {}),
    ...(kind ? { art: kind } : {}),
    ...(offer ? { angebot: offer } : {}),
    ...(minRaw ? { preis_min: minRaw } : {}),
    ...(maxRaw ? { preis_max: maxRaw } : {}),
    ...(sort !== "newest" ? { sort } : {}),
    ...(p > 1 ? { seite: String(p) } : {}),
  });

  // Alte Adresse hinter der letzten Seite: zur ersten, statt „nichts gefunden“ zu behaupten
  if (pastEnd) redirect({ href: { pathname: "/marktplatz", query: query(1) }, locale });

  return (
    <div className="space-y-5">
      <AreaHeader title={t("title")} intro={t("intro")}>
        <Link href="/marktplatz/neu" className="btn-primary hidden min-h-11 md:inline-flex">+ {t("sell")}</Link>
      </AreaHeader>

      <form role="search" className="space-y-3">
        <div className="rounded-2xl border border-line bg-night-2 p-3 sm:p-4">
          <label htmlFor="q" className="mb-1.5 flex items-center gap-2 text-sm font-extrabold"><AreaIcon name="search" className="size-4" />{t("search")}</label>
          <div className="flex gap-2">
            <input id="q" name="q" type="search" defaultValue={q} placeholder={t("searchPlaceholder")} className="input min-w-0" />
            <button type="submit" className="btn-primary min-h-11 shrink-0">{t("searchButton")}</button>
          </div>
        </div>
        {/* Gewählte Schnellfilter bleiben bei einer neuen Suche erhalten */}
        {tcg && <input type="hidden" name="spiel" value={tcg} />}
        {offer && <input type="hidden" name="angebot" value={offer} />}

        {/* Schnellfilter zum Antippen: nochmal tippen nimmt den Filter wieder heraus */}
        <nav aria-label={t("game")} className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <ul className="flex gap-2">
            {TCGS.filter((x) => x !== "other").map((x) => (
              <li key={x} className="shrink-0">
                <Chip href={link({ spiel: tcg === x ? null : x })} on={tcg === x}>{tTcg(x)}</Chip>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label={`${t("offer")} · ${t("priceMax")}`} className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <ul className="flex gap-2">
            {(["sell", "trade", "gift"] as const).map((x) => (
              <li key={x} className="shrink-0">
                <Chip href={link({ angebot: offer === x ? null : x })} on={offer === x}>{tOffer(x)}</Chip>
              </li>
            ))}
            {QUICK_MAX.map((euro) => {
              const on = maxRaw === String(euro);
              return (
                <li key={euro} className="shrink-0">
                  <Chip href={link({ preis_max: on ? null : String(euro) })} on={on}>{t("upTo", { price: `${euro} €` })}</Chip>
                </li>
              );
            })}
          </ul>
        </nav>

        <details open={Boolean(kind || minRaw || sort !== "newest" || (maxRaw && !QUICK_MAX.map(String).includes(maxRaw)))} className="text-sm">
          <summary className="min-h-11 cursor-pointer rounded-xl border border-line bg-night-2 px-3 py-2.5 font-bold text-cream hover:bg-tint/5">{t("moreFilters")}</summary>
          <div className="card mt-2 space-y-3 p-4 sm:p-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label htmlFor="art" className="label">{t("kind")}</label>
                <select id="art" name="art" defaultValue={kind ?? ""} className="input">
                  <option value="">{t("allKinds")}</option>
                  {KINDS.map((x) => <option key={x} value={x}>{tKind(x)}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="sort" className="label">{t("sort")}</label>
                <select id="sort" name="sort" defaultValue={sort} className="input">
                  <option value="newest">{t("sortNewest")}</option>
                  <option value="price_asc">{t("sortPriceAsc")}</option>
                  <option value="price_desc">{t("sortPriceDesc")}</option>
                </select>
              </div>
              <div>
                <label htmlFor="preis_min" className="label">{t("priceMin")}</label>
                <input id="preis_min" name="preis_min" inputMode="decimal" defaultValue={minRaw} className="input" />
              </div>
              <div>
                <label htmlFor="preis_max" className="label">{t("priceMax")}</label>
                <input id="preis_max" name="preis_max" inputMode="decimal" defaultValue={maxRaw} className="input" />
              </div>
            </div>
            <button type="submit" className="btn-primary w-full sm:w-auto">{t("apply")}</button>
          </div>
        </details>
        {filtered && (
          <Link href="/marktplatz" className="link inline-block text-sm">{t("reset")}</Link>
        )}
      </form>

      {qTrim.length >= 2 && (
        <SavedSearchButton
          key={[qTrim, tcg, kind, offer, maxCents].join("|")}
          params={{ q: qTrim, spiel: tcg, art: kind, angebot: offer, preis_max: maxCents !== null ? maxRaw : "" }}
          active={searchActive}
          loggedIn={loggedIn}
        />
      )}

      <p className="text-sm text-cream/60" role="status">{t("results", { count: total })}</p>

      {items.length === 0 ? (
        <p className="card text-cream/70">{filtered ? t("empty") : t("emptyAll")}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((item) => (
            <li key={item.id} className="flex min-w-0">
              <ListingCard item={item} social={{ ...(likes[item.id] ?? { count: 0, liked: false }), viewerId }} />
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav className="flex items-center justify-between text-sm" aria-label={t("page", { page, pages })}>
          {page > 1 ? <Link href={{ pathname: "/marktplatz", query: query(page - 1) }} className="link">← {t("prev")}</Link> : <span />}
          <span className="text-cream/60">{t("page", { page, pages })}</span>
          {page < pages ? <Link href={{ pathname: "/marktplatz", query: query(page + 1) }} className="link">{t("next")} →</Link> : <span />}
        </nav>
      )}
    </div>
  );
}
