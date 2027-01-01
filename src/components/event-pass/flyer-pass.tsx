import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { getEvent } from "@/lib/events";
import { eventTradeAvailable } from "@/lib/event-trade-ready";
import { linkedVisitEvent, physicalTicketStatus, readPhysicalVisit } from "@/lib/event-pass/physical-visit";
import { VisitCamera } from "./visit-camera";
import { VisitStations } from "./visit-stations";
import { getMyProfile } from "@/lib/auth";
import { myTicket, rounds, serverToken } from "@/lib/event-pass/data";
import { flyerPrizeNames } from "@/lib/event-pass/flyer-data";
import { pickFlyerRound } from "@/lib/event-pass/flyer-model";
import { ticketNumber } from "@/lib/event-pass/model";
import { FLYER_PRICE_ROUTE } from "@/lib/event-pass/price-entry";
import { showEventPriceCheck } from "@/lib/event-pass/scanner";
import { Link } from "@/i18n/navigation";
import { HallPlan } from "./hall-plan";
import { EventFloorPlan } from "@/components/event-floor-plan";
import { EventWalkthroughLink } from "@/components/event-walkthrough-link";
import { hasDasKHallPlan } from "@/lib/event-hall-plan";
import { getStandInfoRows } from "@/lib/stand-infos-data";
import { standInfos } from "@/lib/stand-infos";
import { floorLogos } from "@/lib/event-floor-dealers";
import { RefreshTicket } from "./forms";
import { FlyerTicket } from "./flyer-ticket";
import { WinnerSignal } from "./winner-signal";

const pill = "inline-flex min-h-12 items-center justify-center rounded-lg border-2 border-ink bg-night-2 px-2 text-center font-black sm:px-4";

export async function FlyerPass({ probe, scan }: { probe?: string; scan?: string } = {}) {
  const rehearsal = probe !== undefined;
  const [t, labels, locale, pool, browserTicket, token, profile, v, visit, eventId] = await Promise.all([
    getTranslations("EventPassFlyer"), getTranslations("EventPass"), getLocale(),
    rounds({ probe }).catch(() => []), myTicket(probe).catch(() => null), serverToken(false, probe !== undefined), getMyProfile(),
    getTranslations("EventPassVisit"), probe ? null : readPhysicalVisit().catch(() => null), probe ? null : linkedVisitEvent(),
  ]);
  if (probe && !pool.length) notFound();
  const event = eventId ? await getEvent(eventId) : null;
  const showDealerPlan = !rehearsal && event && hasDasKHallPlan(event);
  const showTour = Boolean(showDealerPlan && process.env.RUNDGANG_TEST === "1");
  const [dealerPlanLabel, standRows] = showDealerPlan
    ? await Promise.all([getTranslations("FloorPlan").then(t => t("title")), getStandInfoRows(event.id)])
    : [null, []] as const;
  const visitRound = visit?.number == null ? null : pool.find(r => r.bucket === visit.bucket) ?? null;
  const ticket = visit && visitRound && visit.number != null ? {
    number: Number(visit.number), round_id: visitRound.id,
    status: visit.ticket_id === browserTicket?.id ? browserTicket?.status : await physicalTicketStatus(visit.ticket_id).catch(() => null),
  } : browserTicket;
  const ownRound = pool.find(r => r.id === ticket?.round_id);
  const eventDay = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "Europe/Berlin" });
  const { open, featured } = pickFlyerRound(pool);
  const previewsFor = ownRound ?? featured;
  const prizes = probe ? [] : await flyerPrizeNames(previewsFor).catch(() => []);
  const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin", hourCycle: "h23" });
  const winnerCopy = { headline: t("winnerHeadline"), next: t("winnerNext"), number: t("number"), dismiss: t("winnerDismiss") };
  const drawAt = (when: string) => t("drawAt", { time: time.format(new Date(when)) });
  const canScan = !rehearsal && event?.published;
  const hasTicket = Boolean(ticket && ownRound);
  const showScanFirst = canScan && !visit && !hasTicket;
  const showAfterVisit = !rehearsal && event?.published && Boolean(visit || hasTicket);
  const showOnsiteTrade = !rehearsal && event?.published && visit?.event_id === event.id
    && await eventTradeAvailable(event.id);
  const showPriceLink = profile?.nickname ? showEventPriceCheck(profile) : process.env.SCANNER_FUER_ALLE !== "0";
  const camera = canScan ? <VisitCamera locale={locale} copy={{
    start: v(visit || hasTicket ? "scanAnother" : "scanStart"), instruction: v("scanHint"), cancel: v("scanCancel"),
    unavailable: v("cameraUnavailable"), pending: v("cameraPending"), unknown: v("scanUnknown"),
  }} /> : null;
  return <div className="mx-auto grid max-w-3xl grid-cols-1 gap-5">
    <header id="los" className="relative grid gap-3 rounded-2xl border-2 border-ink bg-[#172335] p-5 text-[#fff5dd] shadow-pop sm:p-8">
      <p className="text-sm font-black uppercase tracking-widest text-[#5ce5e9]">{probe ? labels("probeTag") : t("event")}</p>
      <h1 className="text-3xl leading-tight [overflow-wrap:anywhere] sm:text-6xl">{event?.published ? event.name : labels("title")}</h1>
      {event?.published && <div>
        <p className="font-bold">{eventDay.format(new Date(event.starts_at))}{event.venue && ` · ${event.venue}`}</p>
        <Link href={`/termine/${event.id}`} className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-[#fff5dd] underline underline-offset-4">
          <span aria-hidden>←</span> {v("eventDetails")}
        </Link>
      </div>}
      {rehearsal && <>
        <p className="text-xl font-bold">{t("giveaway")}</p>
        <p>{t("guestHint")}</p>
      </>}
      {showScanFirst && <p className="text-xl font-bold">{v("scanTitle")}</p>}
      {!rehearsal && visit && <p role="status" className="text-xl font-black">{v("checkedIn")}</p>}
      {!rehearsal && (scan === "invalid" || scan === "closed" || scan === "unavailable" || scan === "locked") &&
        <p role="status">{v(`scan_${scan}`)}</p>}
      {showScanFirst && camera}
      {ticket && ownRound ? (
        <div className="rounded-xl border-2 border-ink bg-brand p-4 text-on-brand">
          <p className="text-xl font-black"><span aria-hidden>✓ </span>{t("saved")}</p>
          <p className="mt-1 font-bold">{t("number")}</p>
          <p className="font-display text-5xl font-extrabold tracking-wider">{ticketNumber(ownRound.bucket, ticket.number)}</p>
          <p className="font-bold">{labels(ownRound.bucket)}{!probe && ` · ${drawAt(ownRound.starts_at)}`}</p>
          {!rehearsal && visitRound && visit?.challenge_bonus === true && <p className="mt-2 rounded-lg border border-current p-2 text-sm font-bold">{v("challengeBonus")}</p>}
          <p className="mt-2">{ticket.status ? labels(ticket.status) : t("pickup")}</p>
          {!rehearsal && !profile?.nickname && <p className="mt-2 text-sm">{v("guestReceiptHint")}</p>}
          {ticket.status !== "claimed" && ticket.status !== "absent" && <WinnerSignal locale={locale} probe={probe}
            number={ticketNumber(ownRound.bucket, ticket.number)}
            window={{ startsAt: ownRound.starts_at, endsAt: ownRound.ends_at }} copy={winnerCopy} />}
          {ticket.status !== "claimed" && ticket.status !== "absent" && <RefreshTicket label={labels("refresh")} />}
        </div>
      ) : rehearsal && open ? <FlyerTicket locale={locale} probe={probe} initialized={Boolean(token)} winnerCopy={winnerCopy}
        endsAtByRound={Object.fromEntries(pool.map(r => [r.bucket, r.ends_at]))} copy={{
        join: t("join"), pending: t("pending"), closed: t("closed"), unavailable: t("unavailable"),
        saved: t("saved"), number: t("number"), draw: t("draw"), pickup: t("pickup"), explore: t("discover"), early: labels("early"), late: labels("late"),
      }} /> : rehearsal ? <div><p role="status" className="text-lg font-bold">{!pool.length ? t("notReady") : t("closed")}</p><RefreshTicket label={t("reload")} /></div> :
        visit && <p>{v("noTicket")}</p>}
      {showAfterVisit && <section aria-labelledby="messe-weiter" className="grid gap-3 rounded-xl border-2 border-ink bg-night-2 p-4 text-cream">
        <h2 id="messe-weiter" className="text-xl">{v("afterVisitTitle")}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid content-start gap-1">
            <Link href={`/termine/${event.id}#mitbringen`} prefetch={false} className={pill}>{v("tradeOpen")}</Link>
            <p className="text-sm text-cream/85">{v("tradeHint")}</p>
          </div>
          {showPriceLink && <div className="grid content-start gap-1">
            <a href={`/${locale}${FLYER_PRICE_ROUTE}`} className={pill}>{v("priceOpen")}</a>
            {!profile?.nickname && <p className="text-sm text-cream/85">{v("priceHint")}</p>}
          </div>}
        </div>
        {showOnsiteTrade && <div className="grid gap-1">
          <Link href={`/termine/${event.id}/vor-ort`} prefetch={false} className={pill}>{v("onsiteTrade")}</Link>
          <p className="text-sm text-cream/85">{v("onsiteTradeHint")}</p>
        </div>}
        {!profile?.nickname && <div className="border-t border-line pt-3">
          <p className="text-sm">{v("accountBenefit")}</p>
          <Link href="/weiter/messepass?registrieren=1" prefetch={false} className="link inline-flex min-h-11 items-center font-bold underline">{v("account")}</Link>
        </div>}
      </section>}
      {!showScanFirst && camera}
      {!rehearsal && !event?.published && <p>{v("notLinked")}</p>}
      {!rehearsal && pool.length > 0 && <section aria-label={t("giveaway")} className="grid gap-1">
        <p className="font-bold">{t("giveaway")}</p>
        <ul className="grid gap-1 text-sm">
          {pool.map(r => <li key={r.id}><strong>{labels(r.bucket)}:</strong> {labels("schedule", {
            cutoff: time.format(new Date(r.cutoff_at)), draw: time.format(new Date(r.starts_at)),
          })}</li>)}
        </ul>
      </section>}
    </header>
    {prizes.length > 0 && <section className="rounded-2xl border-2 border-ink bg-night-2 p-4 sm:p-6">
      <h2 className="text-3xl">{t("prizes")}</h2>
      <ul className="mt-3 flex flex-wrap gap-2">
        {prizes.map((prize, i) => <li key={i} className="rounded-lg border border-ink bg-night-3 px-3 py-2 font-bold">{prize}</li>)}
      </ul>
    </section>}
    <section id="entdecken" className="grid gap-3 rounded-2xl border-2 border-ink bg-night-2 p-4 sm:p-6">
      <h2 className="text-3xl">{t("discover")}</h2>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <a className={pill} href="#hallenplan">{labels("plan")}</a>
        {dealerPlanLabel && <a className={pill + " text-center"} href="#haendlerplan">{dealerPlanLabel}</a>}
        {showTour && event && <EventWalkthroughLink label={labels("tour")} eventId={event.id} className={pill + " text-center"} />}
        <a className={pill} href="#trade-area">{labels("spot_trade")}</a>
        {!rehearsal && <a className={pill} href="#messestationen">{v("stations")}</a>}
        <Link className={pill} href="/">{t("app")}</Link>
        {!showAfterVisit && showPriceLink &&
          <a className={pill} href={`/${locale}${FLYER_PRICE_ROUTE}`}>{t(profile?.nickname ? "price" : "priceLogin")}</a>}
      </div>
    </section>
    <HallPlan showTour={rehearsal} />
    {showDealerPlan && <EventFloorPlan id="haendlerplan" logos={floorLogos(event.details?.dealers ?? [], event.details?.floor_brands)} brands={event.details?.floor_brands} infos={standInfos(event.details?.dealers ?? [], standRows)} eventId={event.id} showTour={showTour} />}
    {!rehearsal && <VisitStations />}
  </div>;
}
