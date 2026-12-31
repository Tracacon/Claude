/* eslint-disable @next/next/no-img-element -- Bilder kommen direkt aus Supabase Storage */
import { InlineIcon } from "@/components/area-icons";
import { getTranslations } from "next-intl/server";
import { OfferIcon } from "@/components/offer-icon";
import { CollectionValueCard } from "@/components/collection/collection-value-card";
import { Link } from "@/i18n/navigation";
import {
  COLLECTION_MARKS,
  matchesMark,
  NO_BINDER,
  type BinderSummary,
  type CollectionMark,
} from "@/lib/binder-shared";
import type { CollectionValuation } from "@/lib/collection-value";
import { collectionImage, photoUrl, type CollectionItem } from "@/lib/marketplace";
import { BinderCover } from "./binder-cover";


const markOf = (i: CollectionItem) => (i.status === "collection" ? null : i.offer);

/**
 * Reiter Sammlung: oben ein aufklappbarer Filter (Markierung und Binder).
 * Ohne Filter: Regal mit den Bindern. Mit Filter: alle passenden Karten als Raster.
 */
export async function BinderShelf({
  nickname,
  binders,
  items,
  valuation = null,
  isMe,
  basePath,
  mark = "alle",
  binderFilter = null,
}: {
  nickname: string;
  binders: BinderSummary[];
  items: CollectionItem[];
  valuation?: CollectionValuation | null;
  isMe: boolean;
  /** Adresse des Profils (/profil oder /u/name) für die Filter-Links */
  basePath: string;
  mark?: CollectionMark;
  /** Binder-ID, "ohne" oder null (alle) */
  binderFilter?: string | null;
}) {
  const t = await getTranslations("Collection");
  const loose = items.filter((i) => !i.binder_id);
  const total = items.reduce((n, i) => n + (i.quantity ?? 1), 0);
  const marked = items.filter((i) => i.status !== "collection").length;
  const binderName = new Map(binders.map((b) => [b.id, b.name]));
  const validBinder = binderFilter === NO_BINDER || (binderFilter !== null && binderName.has(binderFilter)) ? binderFilter : null;
  const active = mark !== "alle" || validBinder !== null;
  const emptyShelf = binders.length === 0 && loose.length === 0;

  const inBinder = (i: CollectionItem) =>
    validBinder === null ? true : validBinder === NO_BINDER ? !i.binder_id : i.binder_id === validBinder;
  const shown = items.filter((i) => inBinder(i) && matchesMark(markOf(i), mark));

  const href = (m: CollectionMark, b: string | null) => {
    const q = new URLSearchParams({ tab: "sammlung" });
    if (m !== "alle") q.set("filter", m);
    if (b) q.set("binder", b);
    return `${basePath}?${q.toString()}`;
  };
  const countFor = (m: CollectionMark) => items.filter((i) => inBinder(i) && matchesMark(markOf(i), m)).length;
  const chip = (on: boolean) =>
    `inline-flex min-h-11 max-w-full items-center break-words rounded-full border px-3 py-1.5 text-sm ${on ? "border-brand bg-brand/15 font-semibold text-brand-ink" : "border-line text-cream/75 hover:bg-tint/5"}`;

  const summary = [
    mark !== "alle" ? t(`mark_${mark}`) : null,
    validBinder ? (validBinder === NO_BINDER ? t("noBinder") : binderName.get(validBinder)) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="space-y-4">
      {valuation && (valuation.totalCards > 0 || valuation.isOwner) && (
        <CollectionValueCard valuation={valuation} binders={binders} />
      )}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-black">{t("shelfHeading")}</h2>
          <p className="text-sm text-cream/70">
            {t("count", { count: total })}
            {marked > 0 && ` · ${t("markedCount", { count: marked })}`}
          </p>
        </div>
        {isMe && !emptyShelf && (
          <Link href="/marktplatz/neu?sammlung=1" className="btn-primary min-h-11">+ {t("addCards")}</Link>
        )}
      </header>

      {(items.length > 0 || active) && (
        <details open={active} className="group panel">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
            <span className="flex min-w-0 items-center gap-2">
              <span aria-hidden><InlineIcon name="sliders" /></span>
              <span className="font-semibold">{t("filter")}</span>
              <span className="truncate text-sm text-cream/60">{active ? summary : t("filterAll")}</span>
            </span>
            <span aria-hidden className="text-cream/60 transition-transform group-open:rotate-180">▾</span>
          </summary>
          <div className="space-y-3 border-t border-line px-4 py-3">
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-cream/60">{t("filterShow")}</p>
              <div className="-mx-1 flex flex-wrap gap-2 px-1" role="group" aria-label={t("filterShow")}>
                {COLLECTION_MARKS.map((m) => (
                  <Link key={m} href={href(m, validBinder)} className={chip(mark === m)} aria-current={mark === m ? "true" : undefined}>
                    {t(`mark_${m}`)} ({countFor(m)})
                  </Link>
                ))}
              </div>
            </div>
            {(binders.length > 0 || loose.length > 0) && (
              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-cream/60">{t("filterBinder")}</p>
                <div className="-mx-1 flex flex-wrap gap-2 px-1" role="group" aria-label={t("filterBinder")}>
                  <Link href={href(mark, null)} className={chip(validBinder === null)}>{t("allBinders")}</Link>
                  {binders.map((b) => (
                    <Link key={b.id} href={href(mark, b.id)} className={chip(validBinder === b.id)}><InlineIcon name="folder" /> {b.name}</Link>
                  ))}
                  {loose.length > 0 && (
                    <Link href={href(mark, NO_BINDER)} className={chip(validBinder === NO_BINDER)}>{t("noBinder")}</Link>
                  )}
                </div>
              </div>
            )}
            {active && (
              <Link href={`${basePath}?tab=sammlung`} className="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-brand-ink hover:underline">← {t("backToShelf")}</Link>
            )}
          </div>
        </details>
      )}

      {active && validBinder && (
        <Link href={`/u/${nickname}/binder/${validBinder}`} className="btn-ghost min-h-11">
          {t("browseSelectedBinder")}
        </Link>
      )}

      {active ? (
        shown.length === 0 ? (
          <p className="card py-8 text-center text-sm text-cream/70">{t("filterEmpty")}</p>
        ) : (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5">
            {shown.map((c) => {
              const m = markOf(c);
              return (
                <li key={c.id}>
                  <Link href={`/marktplatz/${c.id}`} className="group block" title={c.title}>
                    <span className="relative block aspect-[63/88] overflow-hidden rounded-md border border-tint/15 bg-night-3 transition-transform group-hover:-translate-y-0.5">
                      {collectionImage(c) ? (
                        <img src={collectionImage(c)!} alt={c.title} loading="lazy" className="h-full w-full object-cover" />
                      ) : (
                        <span className="flex h-full items-center justify-center p-1 text-center text-[11px] text-cream/70">{c.title}</span>
                      )}
                      {m && (
                        <span className="absolute right-1 top-1 rounded bg-brand px-1 py-0.5 text-[10px] font-bold leading-none text-on-brand shadow">
                          <OfferIcon offer={m} className="size-3" />
                        </span>
                      )}
                      {c.quantity > 1 && (
                        <span className="absolute bottom-1 left-1 rounded bg-night/85 px-1 py-0.5 text-[10px] font-semibold leading-none">×{c.quantity}</span>
                      )}
                    </span>
                    <span className="mt-1 block truncate text-xs">{c.title}</span>
                    <span className="block truncate text-[11px] text-cream/55">
                      <InlineIcon name="folder" /> {c.binder_id ? binderName.get(c.binder_id) ?? t("noBinder") : t("noBinder")}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )
      ) : emptyShelf ? (
        <div className="card space-y-2 py-10 text-center">
          <p className="text-3xl" aria-hidden><InlineIcon name="folder" /></p>
          <p className="font-semibold">{isMe ? t("emptyMe") : t("empty")}</p>
          {isMe && <p className="text-sm text-cream/70">{t("emptyMeHint")}</p>}
          {isMe && (
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <Link href="/binder/neu" className="btn-primary min-h-11">{t("firstBinder")}</Link>
              <Link href="/marktplatz/neu?sammlung=1" className="btn-ghost min-h-11">{t("addCards")}</Link>
            </div>
          )}
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-4">
          {binders.map((b) => (
            <li key={b.id}>
              <Link href={`/u/${nickname}/binder/${b.id}`} className="group block" aria-label={t("openBinder", { name: b.name })}>
                <BinderCover
                  name={b.name}
                  color={b.color}
                  effect={b.effect}
                  imageUrl={b.cover_image ? photoUrl(b.owner_id, b.cover_image, "thumb") : null}
                  subtitle={t("count", { count: b.card_count })}
                  locked={b.visibility === "public" ? null : b.visibility}
                />
              </Link>
            </li>
          ))}
          {loose.length > 0 && (
            <li>
              <Link href={`/u/${nickname}/binder/${NO_BINDER}`} className="group block" aria-label={t("openBinder", { name: t("noBinder") })}>
                <BinderCover
                  name={t("noBinder")}
                  color="night"
                  dashed
                  subtitle={t("count", { count: loose.length })}
                />
              </Link>
            </li>
          )}
          {isMe && (
            <li>
              <Link
                href="/binder/neu"
                className="flex aspect-[4/5] flex-col items-center justify-center gap-2 rounded-l-md rounded-r-2xl border-2 border-dashed border-line text-cream/60 hover:border-brand/60 hover:text-brand-ink"
              >
                <span className="text-3xl leading-none">+</span>
                <span className="text-sm font-semibold">{t("newBinder")}</span>
              </Link>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
