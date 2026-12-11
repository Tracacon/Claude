/* eslint-disable @next/next/no-img-element -- Charakterbilder kommen direkt aus Supabase Storage */
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { dealerAvatarUrl } from "@/lib/dealer-challenge";
import { DEALER_PRODUCTS, DEALER_TCGS, type Dealer } from "@/lib/event-details";
import { FLOOR_DEALERS, FLOOR_TABLES } from "@/lib/event-floor-plan";
import { eventDay, eventSheet } from "@/lib/event-format";
import { hasDasKHallPlan } from "@/lib/event-hall-plan";
import type { DealerOverviewEvent } from "@/lib/profiles";

/** Stand und Tische gibt es nur für Termine mit Hallenplan (bisher DAS K, New Year Cardshow). */
export function dealerStand(ev: DealerOverviewEvent): { nr: number; tables: number } | null {
  if (!hasDasKHallPlan(ev)) return null;
  const nr = (ev.odoo_partner_id ? FLOOR_DEALERS.find((d) => d.odoo === ev.odoo_partner_id)?.nr : undefined) ?? ev.challenge?.stand_nr;
  if (!nr) return null;
  return { nr, tables: FLOOR_TABLES.filter((tb) => tb.nr === nr).length };
}

export const isUpcoming = (ev: DealerOverviewEvent) => ev.upcoming;

/** Neuestes öffentliches Händlerprofil von tracacon.de (Sortiment, Link) */
function latestShop(events: DealerOverviewEvent[]): Dealer | null {
  return events.find((ev) => ev.shop)?.shop ?? null;
}

const TCG_LABEL = new Map<string, string>(DEALER_TCGS.map((x) => [x.key, x.label]));

/**
 * Reiter „Händler“ im Profil: Steckbrief, kommende Messen mit Stand und Tischen, vergangene Messen,
 * Händler-Challenge. Status der Anmeldung und Abzeichen-Zahl sieht nur der Händler selbst.
 */
export async function DealerProfile({ events, isMe }: { events: DealerOverviewEvent[]; isMe: boolean }) {
  const t = await getTranslations("DealerProfile");
  const locale = await getLocale();
  const upcoming = events.filter(isUpcoming).reverse(); // nächste zuerst
  const past = events.filter((ev) => !isUpcoming(ev));
  const shop = latestShop(events);
  const shopName = shop?.name ?? events[0]?.name ?? null;
  const visitors = events.reduce((s, ev) => s + (ev.challenge?.claims ?? 0), 0);
  const challengeCount = events.filter((ev) => ev.challenge?.status === "approved").length;
  const tcgs = shop ? shop.tcgs.map((k) => TCG_LABEL.get(k) ?? k) : [];
  if (shop?.other) tcgs.push(shop.other);
  const products = shop ? DEALER_PRODUCTS.filter((p) => shop.products.includes(p.key)) : [];

  const stat = (value: number, label: string) => (
    <div className="flex-1 rounded-xl bg-tint/5 px-2 py-2 text-center">
      <span className="block text-lg font-bold leading-tight">{value}</span>
      <span className="text-xs text-cream/70">{label}</span>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Steckbrief */}
      <section className="card space-y-3" aria-labelledby="haendler-steckbrief">
        <div className="flex items-start gap-3">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-sun/20 text-2xl" aria-hidden>🏪</span>
          <div className="min-w-0 flex-1">
            <h2 id="haendler-steckbrief" className="truncate text-lg font-bold normal-case">{shopName ?? t("title")}</h2>
            <p className="text-sm text-cream/70">{t("subtitle")}</p>
          </div>
        </div>
        <div className="flex gap-2">
          {stat(events.length, t("statEvents", { count: events.length }))}
          {stat(upcoming.length, t("statUpcoming"))}
          {stat(challengeCount, t("statChallenge"))}
        </div>
        {(tcgs.length > 0 || products.length > 0) && (
          <div className="space-y-1.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-cream/60">{t("assortment")}</h3>
            <ul className="flex flex-wrap gap-1.5">
              {tcgs.map((x) => (
                <li key={x} className="rounded-full bg-brand/15 px-2.5 py-1 text-xs font-semibold text-brand-ink">{x}</li>
              ))}
              {products.map((p) => (
                <li key={p.key} className="rounded-full border border-line px-2.5 py-1 text-xs">{t(`product_${p.key}`)}</li>
              ))}
            </ul>
          </div>
        )}
        {shop?.link_url && (
          <a href={shop.link_url} target="_blank" rel="noopener noreferrer nofollow ugc" className="inline-flex max-w-full items-center gap-1 text-sm font-semibold underline decoration-brand decoration-2 underline-offset-4 hover:text-brand-ink">
            <span aria-hidden>🔗</span>
            <span className="truncate">{shop.link_label || shop.link_url.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "")}</span>
          </a>
        )}
        {isMe && (
          <p className="rounded-lg bg-tint/5 p-2.5 text-xs text-cream/75">
            {visitors > 0 ? `${t("visitorsMe", { count: visitors })} ` : ""}
            {t("sourceHint")}
          </p>
        )}
      </section>

      {/* Kommende Messen */}
      <section className="space-y-3" aria-labelledby="haendler-kommend">
        <h2 id="haendler-kommend" className="font-semibold">{t("upcomingTitle")}</h2>
        {upcoming.length === 0 ? (
          <p className="card text-sm text-cream/70">{isMe ? t("upcomingEmptyMe") : t("upcomingEmpty")}</p>
        ) : (
          <ul className="space-y-3">
            {upcoming.map((ev) => {
              const stand = dealerStand(ev);
              const sheet = eventSheet({ starts_at: ev.starts_at, ends_at: ev.ends_at, timezone: null }, locale);
              const where = [ev.venue, ev.city].filter(Boolean).join(", ");
              const c = ev.challenge;
              return (
                <li key={ev.event_id} className="card space-y-3">
                  <div className="flex gap-3">
                    <span aria-hidden className="flex w-14 shrink-0 flex-col items-center self-start rounded-xl border-2 border-[#120d17] bg-brand py-1.5 font-display text-on-brand">
                      <span className="text-xs font-bold uppercase">{sheet.month}</span>
                      <span className="text-2xl font-black leading-none">{sheet.day}</span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <Link href={`/termine/${ev.event_id}`} className="font-bold hover:underline">{ev.event}</Link>
                      <p className="text-sm text-cream/70">{eventDay({ starts_at: ev.starts_at, ends_at: ev.ends_at, timezone: null }, locale)}</p>
                      {where && <p className="truncate text-sm text-cream/70">📍 {where}</p>}
                    </div>
                    {c && (
                      <img src={dealerAvatarUrl(c.avatar)} alt={t("characterAlt", { name: c.display_name })} className="size-14 shrink-0 rounded-full border-2 border-sun object-cover" loading="lazy" />
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {stand && <span className="rounded-full bg-sun/20 px-2.5 py-1 font-semibold">{t("stand", { nr: stand.nr })}</span>}
                    {stand && stand.tables > 0 && <span className="rounded-full bg-tint/10 px-2.5 py-1">{t("tables", { count: stand.tables })}</span>}
                    <span className="rounded-full bg-tint/10 px-2.5 py-1">{t("exhibitsAs", { name: ev.name })}</span>
                    {c?.status === "approved" && <span className="rounded-full bg-brand/15 px-2.5 py-1 font-semibold text-brand-ink">🏅 {t("challengeOn")}</span>}
                  </div>
                  {isMe && hasDasKHallPlan(ev) && (
                    <p className="text-sm">
                      {c ? t(`challenge_${c.status}`) : t("challengeNone")}
                      {c?.claims != null && c.status === "approved" && ` ${t("claims", { count: c.claims })}`}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {stand ? (
                      <Link href={`/termine/${ev.event_id}?stand=${stand.nr}#hallenplan`} className="btn-primary flex-1">{isMe ? t("myStand") : t("toStand")}</Link>
                    ) : (
                      <Link href={`/termine/${ev.event_id}`} className="btn-primary flex-1">{t("toEvent")}</Link>
                    )}
                    {isMe && hasDasKHallPlan(ev) && (
                      <Link href={`/termine/${ev.event_id}/haendler-challenge`} className="btn-ghost flex-1">
                        {c ? t("challengeEdit") : t("challengeJoin")}
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Vergangene Messen */}
      <section className="space-y-3" aria-labelledby="haendler-vergangen">
        <h2 id="haendler-vergangen" className="font-semibold">{t("pastTitle")}</h2>
        {past.length === 0 ? (
          <p className="card text-sm text-cream/70">{t("pastEmpty")}</p>
        ) : (
          <ul className="card divide-y divide-line p-0 sm:p-0">
            {past.map((ev) => {
              const stand = dealerStand(ev);
              const c = ev.challenge?.status === "approved" ? ev.challenge : null;
              return (
                <li key={ev.event_id}>
                  <Link href={`/termine/${ev.event_id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-tint/5">
                    {c ? (
                      <img src={dealerAvatarUrl(c.avatar)} alt="" className="size-10 shrink-0 rounded-full object-cover" loading="lazy" />
                    ) : (
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-tint/10 text-lg" aria-hidden>🎟️</span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{ev.event}</span>
                      <span className="block text-xs text-cream/60">
                        {[
                          eventDay({ starts_at: ev.starts_at, ends_at: ev.ends_at, timezone: null }, locale),
                          ev.city,
                          stand ? t("stand", { nr: stand.nr }) : null,
                        ].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    {isMe && c?.claims != null && <span className="shrink-0 text-xs text-cream/70">🏅 {c.claims}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
