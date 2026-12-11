import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { getMyProfile } from "@/lib/auth";
import { myTicket, rounds, serverToken } from "@/lib/event-pass/data";
import { flyerPrizeNames } from "@/lib/event-pass/flyer-data";
import { pickFlyerRound } from "@/lib/event-pass/flyer-model";
import { ticketNumber, WALKTHROUGH_URL } from "@/lib/event-pass/model";
import { FLYER_PRICE_ROUTE } from "@/lib/event-pass/price-entry";
import { showEventPriceCheck } from "@/lib/event-pass/scanner";
import { Link } from "@/i18n/navigation";
import { HallPlan } from "./hall-plan";
import { RefreshTicket } from "./forms";
import { FlyerTicket } from "./flyer-ticket";
import { WinnerSignal } from "./winner-signal";

const pill = "inline-flex min-h-12 items-center justify-center rounded-lg border-2 border-ink bg-night-2 px-4 font-black";

export async function FlyerPass({ probe }: { probe?: string } = {}) {
  const [t, labels, locale, pool, ticket, token, profile] = await Promise.all([
    getTranslations("EventPassFlyer"), getTranslations("EventPass"), getLocale(),
    rounds({ probe }).catch(() => []), myTicket(probe).catch(() => null), serverToken(false, probe !== undefined), getMyProfile(),
  ]);
  if (probe && !pool.length) notFound();
  const ownRound = pool.find(r => r.id === ticket?.round_id);
  const { open, featured } = pickFlyerRound(pool);
  const previewsFor = ownRound ?? featured;
  const prizes = probe ? [] : await flyerPrizeNames(previewsFor).catch(() => []);
  const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin", hourCycle: "h23" });
  const winnerCopy = { headline: t("winnerHeadline"), next: t("winnerNext"), number: t("number"), dismiss: t("winnerDismiss") };
  const drawAt = (when: string) => t("drawAt", { time: time.format(new Date(when)) });
  return <div className="mx-auto grid max-w-3xl gap-5">
    <header id="los" className="relative grid gap-3 rounded-2xl border-2 border-ink bg-[#172335] p-5 text-[#fff5dd] shadow-pop sm:p-8">
      <p className="text-sm font-black uppercase tracking-widest text-[#5ce5e9]">{probe ? labels("probeTag") : t("event")}</p>
      <h1 className="text-4xl leading-none sm:text-6xl">{labels("title")}</h1>
      <p className="text-xl font-bold">{t("giveaway")}</p>
      {previewsFor && !probe && <p className="font-bold">{labels(previewsFor.bucket)} · {drawAt(previewsFor.starts_at)}</p>}
      <p>{t("guestHint")}</p>
      {ticket && ownRound ? (
        <div className="rounded-xl border-2 border-ink bg-brand p-4 text-on-brand">
          <p className="text-xl font-black"><span aria-hidden>✓ </span>{t("saved")}</p>
          <p className="mt-1 font-bold">{t("number")}</p>
          <p className="font-display text-5xl font-extrabold tracking-wider">{ticketNumber(ownRound.bucket, ticket.number)}</p>
          <p className="font-bold">{labels(ownRound.bucket)}{!probe && ` · ${drawAt(ownRound.starts_at)}`}</p>
          <p className="mt-2">{ticket.status ? labels(ticket.status) : t("pickup")}</p>
          {ticket.status !== "claimed" && ticket.status !== "absent" && <WinnerSignal locale={locale} probe={probe}
            number={ticketNumber(ownRound.bucket, ticket.number)}
            window={{ startsAt: ownRound.starts_at, endsAt: ownRound.ends_at }} copy={winnerCopy} />}
          {ticket.status !== "claimed" && ticket.status !== "absent" && <RefreshTicket label={labels("refresh")} />}
        </div>
      ) : open ? <FlyerTicket locale={locale} probe={probe} initialized={Boolean(token)} winnerCopy={winnerCopy}
        endsAtByRound={Object.fromEntries(pool.map(r => [r.bucket, r.ends_at]))} copy={{
        join: t("join"), pending: t("pending"), closed: t("closed"), unavailable: t("unavailable"),
        saved: t("saved"), number: t("number"), draw: t("draw"), pickup: t("pickup"), explore: t("discover"), early: labels("early"), late: labels("late"),
      }} /> : <div><p role="status" className="text-lg font-bold">{!pool.length ? t("notReady") : t("closed")}</p><RefreshTicket label={t("reload")} /></div>}
      {!probe && pool.length > 0 && <ul className="grid gap-1 text-sm">
        {pool.map(r => <li key={r.id}><strong>{labels(r.bucket)}:</strong> {labels("schedule", {
          cutoff: time.format(new Date(r.cutoff_at)), draw: time.format(new Date(r.starts_at)),
        })}</li>)}
      </ul>}
    </header>
    {prizes.length > 0 && <section className="rounded-2xl border-2 border-ink bg-night-2 p-4 sm:p-6">
      <h2 className="text-3xl">{t("prizes")}</h2>
      <ul className="mt-3 flex flex-wrap gap-2">
        {prizes.map((prize, i) => <li key={i} className="rounded-lg border border-ink bg-night-3 px-3 py-2 font-bold">{prize}</li>)}
      </ul>
    </section>}
    <section id="entdecken" className="grid gap-3 rounded-2xl border-2 border-ink bg-night-2 p-4 sm:p-6">
      <h2 className="text-3xl">{t("discover")}</h2>
      <div className="flex flex-wrap gap-2">
        <a className={pill} href="#hallenplan">{labels("plan")}</a>
        <a className={pill} href="#trade-area">{labels("spot_trade")}</a>
        <Link className={pill} href="/">{t("app")}</Link>
        <a className={pill} href={WALKTHROUGH_URL} target="_blank" rel="noopener noreferrer">{labels("tour")}</a>
        {(!profile?.nickname || showEventPriceCheck(profile)) &&
          <a className={pill} href={`/${locale}${FLYER_PRICE_ROUTE}`}>{t(profile?.nickname ? "price" : "priceLogin")}</a>}
      </div>
    </section>
    <HallPlan />
  </div>;
}
