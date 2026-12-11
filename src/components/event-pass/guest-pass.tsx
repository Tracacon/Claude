import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { HallPlan } from "@/components/event-pass/hall-plan";
import { GuestForm, RefreshTicket } from "@/components/event-pass/forms";
import { preparePass, prepareProbe, registerPass, registerProbe } from "@/lib/event-pass/actions";
import { myTicket, rounds, serverToken } from "@/lib/event-pass/data";
import { registerOpen, TEST_PASS_CODE, ticketNumber, WALKTHROUGH_URL } from "@/lib/event-pass/model";
import { getMyProfile } from "@/lib/auth";
import { showEventPriceCheck } from "@/lib/event-pass/scanner";
import { Link } from "@/i18n/navigation";
import { PRICE_CHECK_HREF } from "@/components/add-choices";

const main = "inline-flex min-h-12 items-center justify-center rounded-lg border-2 border-ink bg-btn px-4 py-2 font-black text-on-btn";
const secondary = "inline-flex min-h-12 items-center justify-center rounded-lg border-2 border-ink bg-night-2 px-4 py-2 font-black";

export async function GuestPass({ probe }: { probe?: string } = {}) {
  const rehearsal = probe !== undefined;
  const [t, locale, pool, ticket, token, profile] = await Promise.all([
    getTranslations("EventPass"), getLocale(), rounds({ probe }), myTicket(probe), serverToken(false, rehearsal), getMyProfile(),
  ]);
  if (rehearsal && !pool.length) notFound();
  const round = pool.find(r => r.id === ticket?.round_id);
  const open = pool.some(r => registerOpen(r));
  const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin", hourCycle: "h23" });
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <header className="relative isolate overflow-hidden rounded-2xl border-2 border-ink bg-[#172335] p-5 text-[#fff5dd] shadow-pop sm:p-8">
        <p className="mb-2 text-sm font-black uppercase tracking-widest text-[#5ce5e9]">{t(rehearsal ? "probeTag" : "overline")}</p>
        <h1 className="text-5xl leading-[.95] sm:text-7xl">{t("title")}</h1>
        <p className="mt-3 max-w-sm font-bold">{t("intro")}</p>
      </header>
      <section id="los" className="scroll-mt-24 rounded-2xl border-2 border-ink bg-night-2 p-4 sm:p-6">
        <h2 className="text-3xl">{t("giveaway")}</h2>
        <p className="mb-4">{t("pickupRule")}</p>
        {rehearsal && <p className="mb-4 font-bold">{t("probeCode", { code: TEST_PASS_CODE })}</p>}
        {ticket && round ? (
          <div className="rounded-xl border-2 border-ink bg-brand p-4 text-on-brand">
            <p className="font-bold">{t("ticket")}</p>
            <p className="font-display text-5xl font-extrabold tracking-wider">{ticketNumber(round.bucket, ticket.number)}</p>
            <p className="font-bold">{t(round.bucket)}{!rehearsal && ` · ${time.format(new Date(round.starts_at))}`}</p>
            <p className="mt-2">{t(ticket.status ?? "waiting")}</p>
            {ticket.pickup && <p className="mt-2 font-black">{t("showCode")}: <span className="font-mono">{ticket.pickup}</span></p>}
            {ticket.status !== "claimed" && ticket.status !== "absent" &&
              <RefreshTicket label={t("refresh")} />}
          </div>
        ) : open ? token ? (
          <GuestForm submitAction={rehearsal ? registerProbe.bind(null, probe) : registerPass} copy={{ label: t("venueCode"), submit: t("join"), pending: t("pending"),
            unavailable: t("unavailable"), code: t("badCode"), closed: t("closed") }} />
        ) : (
          <form action={rehearsal ? prepareProbe.bind(null, probe) : preparePass}><button className={main}>{t("join")}</button></form>
        ) : <p role="status" className="font-bold">{t(pool.length ? "closed" : "notOpen")}</p>}
        {!rehearsal && pool.length > 0 && <ul className="mt-4 grid gap-2 text-sm">
          {pool.map(r => <li key={r.id}><strong>{t(r.bucket)}:</strong> {t("schedule", {
            cutoff: time.format(new Date(r.cutoff_at)), draw: time.format(new Date(r.starts_at)),
          })}</li>)}
        </ul>}
      </section>
      <HallPlan />
      <section className="grid gap-3 rounded-2xl border-2 border-ink bg-night-2 p-4 sm:p-6">
        <h2 className="text-3xl">{t("whatNext")}</h2>
        <div className="flex flex-wrap gap-3">
          <a className={secondary} href={WALKTHROUGH_URL} target="_blank" rel="noopener noreferrer">{t("tour")}</a>
          {showEventPriceCheck(profile) && <Link className={secondary} href={PRICE_CHECK_HREF}>{t("price")}</Link>}
        </div>
      </section>
    </div>
  );
}
