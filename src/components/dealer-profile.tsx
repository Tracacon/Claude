/* eslint-disable @next/next/no-img-element -- Logos, Charakter- und Titelbilder kommen direkt aus Supabase Storage bzw. von tracacon.de */
import type { ReactNode } from "react";
import { InlineIcon } from "@/components/area-icons";
import { getLocale, getTranslations } from "next-intl/server";
import { DealerOfferForm } from "@/components/dealer-offer-form";
import { Link } from "@/i18n/navigation";
import { canUseStandTools, getMyProfile } from "@/lib/auth";
import { dealerAvatarUrl, dealerLogoUrl } from "@/lib/dealer-challenge";
import { DEALER_PRODUCTS, DEALER_TCGS } from "@/lib/event-details";
import { FLOOR_DEALERS, FLOOR_TABLES, standLabel } from "@/lib/event-floor-plan";
import { eventDay, eventSheet } from "@/lib/event-format";
import { dealerChallengeEnabled } from "@/lib/event-feature-availability";
import { hasDasKHallPlan } from "@/lib/event-hall-plan";
import type { EventSummary } from "@/lib/events";
import type { DealerOverviewEvent, DealerShop } from "@/lib/profiles";

/** Stand und Tische gibt es nur für Termine mit Hallenplan (bisher DAS K, New Year Cardshow). */
export function dealerStand(ev: DealerOverviewEvent): { nr: number; tables: number } | null {
  if (!hasDasKHallPlan(ev)) return null;
  const nr = (ev.odoo_partner_id ? FLOOR_DEALERS.find((d) => d.odoo === ev.odoo_partner_id)?.nr : undefined) ?? ev.challenge?.stand_nr;
  if (!nr) return null;
  return { nr, tables: FLOOR_TABLES.filter((tb) => tb.nr === nr).length };
}

export const isUpcoming = (ev: DealerOverviewEvent) => ev.upcoming;
export const upcomingDealerEvents = (events: DealerOverviewEvent[]) => events.filter(isUpcoming).sort((a,b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));

const TCG_LABEL = new Map<string, string>(DEALER_TCGS.map((x) => [x.key, x.label]));
const PRODUCT_KEYS = DEALER_PRODUCTS.map((p) => p.key) as readonly string[];

/**
 * Was Besucher vom Shop sehen: zuerst das, was der Händler in der App selbst eingetragen hat,
 * sonst sein öffentliches Händlerprofil von tracacon.de (nur mit Zustimmung vorhanden).
 */
function shopCard(events: DealerOverviewEvent[], own: DealerShop | null) {
  const odoo = events.find((ev) => ev.shop)?.shop ?? null;
  const odooTcgs = odoo ? [...odoo.tcgs.map((k) => TCG_LABEL.get(k) ?? k), ...(odoo.other ? [odoo.other] : [])] : [];
  return {
    name: own?.shop_name ?? odoo?.name ?? events[0]?.name ?? null,
    about: own?.about ?? null,
    logo: own?.logo ? dealerLogoUrl(own.logo) : odoo?.logo_url ?? null,
    link: own?.link_url ?? odoo?.link_url ?? null,
    linkLabel: own?.link_url ? null : odoo?.link_label ?? null,
    tcgs: own && own.tcgs.length ? own.tcgs.map((k) => TCG_LABEL.get(k) ?? k) : odooTcgs,
    products: (own && own.products.length ? own.products : odoo?.products ?? []).filter((k) => PRODUCT_KEYS.includes(k)),
  };
}

const prettyLink = (url: string) => url.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "");

/**
 * Reiter „Händler“ im Profil: Schaufenster mit Logo, kommende Messen mit Stand, Tischen und „Das bringe ich mit“,
 * vergangene Messen, Händler-Challenge. Bearbeiten, Challenge-Status und Abzeichen-Zahl sieht nur der Händler selbst.
 */
export async function DealerProfile({ events, shop: ownShop, isMe, isPrivate = false, shopHref, listingCount, bookable = [], demo = false }: {
  /** Händler-Ansicht des Teams: Beispiel-Messen, nur für das Team-Mitglied selbst sichtbar */
  demo?: boolean;
  events: DealerOverviewEvent[];
  shop: DealerShop | null;
  isMe: boolean;
  /** Profil steht auf „Nur meine Follower“: dann fehlt der Händler im Hallenplan und 3D-Rundgang */
  isPrivate?: boolean;
  /** Reiter „Inserate“ dieses Profils = Shop des Händlers in der App */
  shopHref: string;
  listingCount: number;
  /** Nur für den Händler selbst: weitere Messen, auf denen noch Tische frei sind */
  bookable?: EventSummary[];
}) {
  const t = await getTranslations("DealerProfile");
  const tLabels = await getTranslations("Labels");
  const locale = await getLocale();
  const standTools = isMe && canUseStandTools(await getMyProfile());
  const upcoming = upcomingDealerEvents(events); // nächste zuerst
  const past = events.filter((ev) => !isUpcoming(ev)).sort((a,b) => Date.parse(b.starts_at) - Date.parse(a.starts_at));
  const shop = shopCard(events, ownShop);
  const visitors = events.reduce((s, ev) => s + (ev.challenge?.claims ?? 0), 0);
  const cover = upcoming.find((ev) => ev.cover_url)?.cover_url ?? null;
  const when = (ev: { starts_at: string; ends_at: string }) => ({ starts_at: ev.starts_at, ends_at: ev.ends_at, timezone: null });

  const chips = (tcgs: string[], products: string[]) => (
    <ul className="flex flex-wrap gap-1.5">
      {tcgs.map((x) => (
        <li key={x} className="rounded-full border-2 border-[#120d17] bg-brand px-2.5 py-0.5 text-xs font-bold text-[#120d17]">{x}</li>
      ))}
      {products.map((k) => (
        <li key={k} className="rounded-full border-2 border-[#120d17] bg-sun px-2.5 py-0.5 text-xs font-bold text-[#120d17]">{t(`product_${k}`)}</li>
      ))}
    </ul>
  );

  const stat = (icon: ReactNode, value: number, label: string, href: string) => (
    <Link href={href} className="min-w-0 flex-1 rounded-xl border-2 border-ink bg-night-2 px-1 py-2 text-center hover:border-brand hover:bg-night-3 focus-visible:outline-2 focus-visible:outline-brand">
      <span className="block font-display text-2xl font-black leading-none"><span aria-hidden className="mr-1 text-lg">{icon}</span>{value}</span>
      <span className="block text-xs leading-tight text-cream/85">{label}</span>
    </Link>
  );

  return (
    <div className="space-y-6">
      {demo && <p className="rounded-xl border-2 border-dashed border-sun bg-sun/10 p-3 text-sm"><InlineIcon name="eye" /> {t("demoHint")}</p>}
      {isMe && isPrivate && (
        <div role="status" className="space-y-2 rounded-xl border-2 border-sun bg-sun/15 p-3.5 text-sm">
          <p className="font-bold"><InlineIcon name="lock" /> {t("privateWarningTitle")}</p>
          <p className="text-cream/90">{t("privateWarningText")}</p>
          <Link href="/einstellungen/privatsphaere" className="link inline-flex min-h-11 items-center font-semibold">
            {t("privateWarningAction")} →
          </Link>
        </div>
      )}
      {/* Schaufenster */}
      <section className="card overflow-hidden p-0 sm:p-0" aria-labelledby="haendler-schaufenster">
        <div className="relative h-28 border-b-[3px] border-[#120d17] bg-[linear-gradient(115deg,var(--color-brand)_0%,var(--color-brand)_45%,var(--color-sun)_45%,var(--color-sun)_100%)]">
          {cover && <img src={cover} alt="" aria-hidden className="absolute inset-0 size-full object-cover opacity-60 mix-blend-multiply" loading="lazy" />}
          <span className="kicker absolute right-3 top-3 -rotate-2"><InlineIcon name="shop" /> {t("badge")}</span>
        </div>
        <div className="space-y-4 px-4 pb-4 sm:px-6 sm:pb-6">
          <div className="-mt-12 flex items-end gap-3">
            <span className="relative grid size-24 shrink-0 place-items-center overflow-hidden rounded-2xl border-[3px] border-[#120d17] bg-white text-4xl shadow-[4px_4px_0_#120d17]">
              {shop.logo ? <img src={shop.logo} alt={t("logoAlt", { name: shop.name ?? "" })} className="size-full object-cover" /> : <span aria-hidden><InlineIcon name="shop" /></span>}
            </span>
            <div className="min-w-0 flex-1 pb-1">
              <h2 id="haendler-schaufenster" className="truncate font-display text-3xl font-black uppercase leading-none">{shop.name ?? t("title")}</h2>
              <p className="text-sm text-cream/70">{t("subtitle")}</p>
            </div>
          </div>

          {shop.about && <p className="whitespace-pre-line text-[15px]">{shop.about}</p>}
          {(shop.tcgs.length > 0 || shop.products.length > 0) && chips(shop.tcgs, shop.products)}
          {shop.link && (
            <a href={shop.link} target="_blank" rel="noopener noreferrer nofollow ugc" className="inline-flex max-w-full items-center gap-1 text-sm font-semibold underline decoration-brand decoration-2 underline-offset-4 hover:text-brand-ink">
              <span aria-hidden><InlineIcon name="link" /></span>
              <span className="truncate">{shop.linkLabel || prettyLink(shop.link)}</span>
            </a>
          )}

          <div className="flex gap-2">
            {stat(<InlineIcon name="tent" />, past.length, t("pastTitle"), "#haendler-vergangen")}
            {stat(<InlineIcon name="calendar" />, upcoming.length, t("upcomingTitle"), "#haendler-kommend")}
            {stat(<InlineIcon name="bag" />, listingCount, t("statListings", { count: listingCount }), shopHref)}
          </div>

          <div className="flex flex-wrap gap-2">
            <Link href={isMe ? "/meine-inserate" : shopHref} className="btn-primary flex-1 whitespace-nowrap"><InlineIcon name="bag" /> {isMe ? t("myShop") : t("toShop")}</Link>
            {isMe && <Link href="/haendler/profil" className="btn-ghost flex-1 whitespace-nowrap"><InlineIcon name="pencil" /> {t("editShop")}</Link>}
          </div>
          {isMe && !standTools && <p className="rounded-lg border-2 border-dashed border-ink bg-night-3/50 p-2.5 text-sm" data-testid="stand-werkzeuge-bald"><InlineIcon name="tag" /> {tLabels("toolsSoon")}</p>}
          {standTools && (
            <div className="space-y-2 rounded-xl border-2 border-ink bg-night-3/50 p-3" data-testid="stand-werkzeuge">
              <p className="font-bold"><InlineIcon name="tag" /> {tLabels("toolsTitle")}</p>
              <p className="text-sm text-cream/75">{tLabels("toolsIntro")}</p>
              <div className="flex flex-wrap gap-2">
                <Link href="/haendler/verkauf" className="btn-primary flex-1 whitespace-nowrap"><InlineIcon name="camera" /> {tLabels("toolScan")}</Link>
                <Link href="/haendler/etiketten" className="btn-ghost flex-1 whitespace-nowrap"><InlineIcon name="tag" /> {tLabels("toolLabels")}</Link>
                <Link href="/haendler/verkaeufe" className="btn-ghost flex-1 whitespace-nowrap"><InlineIcon name="receipt" /> {tLabels("toolSales")}</Link>
              </div>
            </div>
          )}
          {isMe && !ownShop && <p className="rounded-lg border-2 border-dashed border-sun bg-sun/10 p-2.5 text-sm">{t("setupHint")}</p>}
          {isMe && visitors > 0 && <p className="text-sm text-cream/75"><InlineIcon name="medal" /> {t("visitorsMe", { count: visitors })}</p>}
        </div>
      </section>

      {/* Kommende Messen */}
      <section className="space-y-3" aria-labelledby="haendler-kommend">
        <div>
          <span className="kicker">{t("upcomingKicker")}</span>
          <h2 id="haendler-kommend" className="scroll-mt-24 text-xl font-bold">{t("upcomingTitle")}</h2>
        </div>
        {upcoming.length === 0 ? (
          <p className="card text-sm text-cream/70">{isMe ? t("upcomingEmptyMe") : t("upcomingEmpty")}</p>
        ) : (
          <ul className="space-y-4">
            {upcoming.map((ev) => {
              const stand = dealerStand(ev);
              const sheet = eventSheet(when(ev), locale);
              const where = [ev.venue, ev.city].filter(Boolean).join(", ");
              const c = ev.challenge;
              const offer = ev.offer ?? null;
              const offerTcgs = (offer?.tcgs ?? []).map((k) => TCG_LABEL.get(k) ?? k);
              const offerProducts = (offer?.products ?? []).filter((k) => PRODUCT_KEYS.includes(k));
              const hasOffer = Boolean(offer && (offerTcgs.length || offerProducts.length || offer.note));
              return (
                <li key={ev.event_id} className="card overflow-hidden p-0 sm:p-0">
                  <div className="relative h-24 border-b-[3px] border-[#120d17] bg-brand">
                    {ev.cover_url && <img src={ev.cover_url} alt="" aria-hidden className="absolute inset-0 size-full object-cover" loading="lazy" />}
                    <span aria-hidden className="absolute bottom-0 left-4 flex w-14 translate-y-1/3 flex-col items-center rounded-xl border-2 border-[#120d17] bg-sun py-1.5 font-display text-[#120d17] shadow-[3px_3px_0_#120d17]">
                      <span className="text-xs font-bold uppercase">{sheet.month}</span>
                      <span className="text-2xl font-black leading-none">{sheet.day}</span>
                    </span>
                    {stand && (
                      <span className="absolute right-3 top-3 rotate-2 rounded-lg border-2 border-[#120d17] bg-white px-2.5 py-1 font-display text-lg font-black uppercase leading-none text-[#120d17] shadow-[3px_3px_0_#120d17]">
                        {t("stand", { nr: standLabel(stand.nr) })}
                      </span>
                    )}
                    {c && (
                      <img src={dealerAvatarUrl(c.avatar)} alt={t("characterAlt", { name: c.display_name })} className="absolute bottom-0 right-4 size-16 translate-y-1/3 rounded-full border-[3px] border-[#120d17] bg-white object-cover" loading="lazy" />
                    )}
                  </div>
                  <div className="space-y-3 px-4 pb-4 pt-7 sm:px-6 sm:pb-6">
                    <div>
                      <Link href={`/termine/${ev.event_id}`} className="font-display text-2xl font-black leading-tight hover:underline">{ev.event}</Link>
                      <p className="text-sm text-cream/75">{eventDay(when(ev), locale)}{where && <> · <InlineIcon name="pin" /> {where}</>}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-xs">
                      {stand && stand.tables > 0 && <span className="rounded-full bg-tint/10 px-2.5 py-1 font-semibold"><InlineIcon name="table" /> {t("tables", { count: stand.tables })}</span>}
                      <span className="rounded-full bg-tint/10 px-2.5 py-1">{t("exhibitsAs", { name: ev.name })}</span>
                      {dealerChallengeEnabled(ev.event_id) && c?.status === "approved" && <span className="rounded-full bg-brand/15 px-2.5 py-1 font-semibold text-brand-ink"><InlineIcon name="medal" /> {t("challengeOn")}</span>}
                    </div>

                    {(hasOffer || isMe) && (
                      <div className="space-y-2 rounded-xl border-2 border-dashed border-ink/40 p-3">
                        <h3 className="font-display text-base font-extrabold"><InlineIcon name="bag" /> {isMe ? t("offerTitleMe") : t("offerTitle")}</h3>
                        {hasOffer ? (
                          <>
                            {chips(offerTcgs, offerProducts)}
                            {offer?.note && <p className="whitespace-pre-line text-sm">{offer.note}</p>}
                          </>
                        ) : (
                          <p className="text-sm text-cream/70">{t("offerEmptyMe")}</p>
                        )}
                        {isMe && (
                          <details className="group">
                            <summary className="cursor-pointer list-none text-sm font-semibold underline decoration-brand decoration-2 underline-offset-4 [&::-webkit-details-marker]:hidden">
                              <InlineIcon name="pencil" /> {t("offerEdit")}
                            </summary>
                            <DealerOfferForm
                              eventId={ev.event_id}
                              initial={{ tcgs: offer?.tcgs ?? ownShop?.tcgs ?? [], products: offer?.products ?? ownShop?.products ?? [], note: offer?.note ?? "" }}
                            />
                          </details>
                        )}
                      </div>
                    )}

                    {isMe && hasDasKHallPlan(ev) && dealerChallengeEnabled(ev.event_id) && (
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
                      {isMe && hasDasKHallPlan(ev) && dealerChallengeEnabled(ev.event_id) && (
                        <Link href={`/termine/${ev.event_id}/haendler-challenge`} className="btn-ghost flex-1">
                          {c ? t("challengeEdit") : t("challengeJoin")}
                        </Link>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Nur für den Händler: weitere Messen mit freien Tischen */}
      {isMe && bookable.length > 0 && (
        <section className="space-y-3" aria-labelledby="haendler-buchen">
          <div>
            <span className="kicker">{t("bookKicker")}</span>
            <h2 id="haendler-buchen" className="text-xl font-bold">{t("bookTitle")}</h2>
            <p className="text-sm text-cream/70">{t("bookHint")}</p>
          </div>
          <ul className="space-y-2">
            {bookable.map((e) => (
              <li key={e.id} className="card flex flex-wrap items-center gap-3">
                <span className="min-w-0 flex-1 basis-40">
                  <span className="block truncate font-semibold">{e.name}</span>
                  <span className="block text-xs text-cream/60">
                    {[eventDay(e, locale), e.city, e.tables ? t("tablesFree", { count: e.tables.free }) : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <Link href={`/termine/${e.id}#haendler`} className="btn-primary">{t("book")}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Nur für den Händler: Freigabe für eine weitere Messe beantragen */}
      {isMe && (
        <p className="text-sm">
          {t("requestMoreHint")}{" "}
          <Link href="/haendler?weitere=1" className="link inline-flex min-h-11 items-center font-semibold">{t("requestMore")} →</Link>
        </p>
      )}

      {/* Vergangene Messen */}
      <section className="space-y-3" aria-labelledby="haendler-vergangen">
        <h2 id="haendler-vergangen" className="scroll-mt-24 text-xl font-bold">{t("pastTitle")}</h2>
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
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sun/30 text-lg" aria-hidden><InlineIcon name="tent" /></span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{ev.event}</span>
                      <span className="block text-xs text-cream/60">
                        {[eventDay(when(ev), locale), ev.city, stand ? t("stand", { nr: standLabel(stand.nr) }) : null].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    {isMe && c?.claims != null && <span className="shrink-0 text-xs text-cream/70"><InlineIcon name="medal" /> {c.claims}</span>}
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
