/* eslint-disable @next/next/no-img-element -- Bilder kommen direkt aus Supabase Storage */
import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { PriceTag } from "@/components/listing-card";
import { AreaHeader } from "@/components/area-navigation";
import { Link } from "@/i18n/navigation";
import { requireProfile } from "@/lib/auth";
import { collectionImage, type ListingStatus, type Offer, type Tcg } from "@/lib/marketplace";
import { groupMine, MINE_VIEWS, parseMineView } from "@/lib/my-listings";
import { createClient } from "@/lib/supabase/server";

type Mine = {
  id: string;
  title: string;
  tcg: Tcg;
  offer: Offer;
  price_cents: number | null;
  status: ListingStatus;
  removed_reason: string | null;
  created_at: string;
  cover_photo_id: string | null;
};

export async function generateMetadata({ params }: PageProps<"/[locale]/meine-inserate">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Listing" });
  return { title: t("mineTitle") };
}

const statusColor: Record<ListingStatus, string> = {
  collection: "bg-tint/10 text-cream/80",
  active: "bg-ok/15 text-ok",
  reserved: "bg-brand/15 text-brand-ink",
  done: "bg-tint/10 text-cream/70",
  removed: "bg-danger/15 text-danger",
};

export default async function MyListingsPage({ params, searchParams }: PageProps<"/[locale]/meine-inserate">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const profile = await requireProfile();
  const supabase = await createClient();
  // Kartenbild und „VB“ liefert my_listings nicht mit
  const [{ data }, { data: extra }] = await Promise.all([
    supabase.rpc("my_listings"),
    supabase.from("listings").select("id, card_image, negotiable").eq("owner_id", profile.id).order("created_at", { ascending: false }),
  ]);
  const all = (data ?? []) as Mine[];
  const extras = new Map((extra ?? []).map((x) => [x.id as string, x as { card_image: string | null; negotiable: boolean }]));
  const groups = groupMine(all);
  const view = parseMineView((await searchParams).ansicht);
  const items = groups[view];

  const t = await getTranslations("Listing");
  const tStatus = await getTranslations("Status");
  const tTcg = await getTranslations("Tcg");
  const format = await getFormatter();

  return (
    <div className="space-y-4">
      <AreaHeader title={t("mineTitle")}>
        <Link href="/marktplatz/neu" className="btn-primary min-h-11">+ {t("mineNew")}</Link>
      </AreaHeader>
      {all.length > 0 && (
        <nav className="flex flex-wrap gap-2" aria-label={t("mineFilter")}>
          {MINE_VIEWS.map((v) => (
            <Link
              key={v}
              href={v === "inserate" ? "/meine-inserate" : `/meine-inserate?ansicht=${v}`}
              aria-current={view === v ? "page" : undefined}
              className={`inline-flex min-h-11 items-center rounded-full border px-3 text-sm ${
                view === v ? "border-brand bg-brand/15 font-semibold text-brand-ink" : "border-line text-cream/75"
              }`}
            >
              {t(`mineView_${v}`)} ({groups[v].length})
            </Link>
          ))}
        </nav>
      )}
      {items.length === 0 ? (
        <p className="card text-cream/70">{all.length === 0 ? t("mineEmpty") : t(`mineEmpty_${view}`)}</p>
      ) : (
        <ul className="space-y-2">
          {items.map((l) => {
            const more = extras.get(l.id);
            const image = collectionImage({ owner_id: profile.id, cover_photo_id: l.cover_photo_id, card_image: more?.card_image });
            return (
            <li key={l.id}>
              <Link href={`/marktplatz/${l.id}`} className="card flex gap-3 p-3 hover:border-brand/50 sm:p-3">
                <div className="h-20 w-16 shrink-0 overflow-hidden rounded-lg bg-night-3">
                  {image && (
                    <img src={image} alt="" loading="lazy" className="h-full w-full object-cover" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{l.title}</p>
                  <p className="text-xs text-cream/60">
                    {tTcg(l.tcg)} · {format.dateTime(new Date(l.created_at), { dateStyle: "short" })}
                  </p>
                  {/* Reine Sammlungskarten stehen nicht zum Tausch oder Verkauf */}
                  {l.status !== "collection" && (
                    <p className="text-sm font-bold text-brand-ink">
                      <PriceTag offer={l.offer} cents={l.price_cents} negotiable={more?.negotiable ?? false} />
                    </p>
                  )}
                  {l.status === "removed" && l.removed_reason && (
                    <p className="mt-1 line-clamp-2 text-xs text-danger">{l.removed_reason}</p>
                  )}
                </div>
                <span className={`h-fit shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${statusColor[l.status]}`}>
                  {tStatus(l.status)}
                </span>
              </Link>
            </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
