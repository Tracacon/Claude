import { AreaHeader } from "@/components/area-navigation";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { getEvents } from "@/lib/events";
import { configuredVisitEvent } from "@/lib/event-pass/physical-visit";
import { VisitLinkForm } from "@/components/event-pass/visit-link-form";
import { getLocale, getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/auth";
import { DrawControl } from "@/components/event-pass/draw-control";
import { FlyerQr } from "@/components/event-pass/flyer-qr";
import { FlyerTally } from "@/components/event-pass/flyer-tally";
import { FlyerPrizeToggle } from "@/components/event-pass/flyer-prize-toggle";
import { passConfigured, rounds } from "@/lib/event-pass/data";
import { hasServiceKey } from "@/lib/service";
import { currentRegieForm, readRegie } from "@/lib/event-pass/regie-data";
import { RegieLive, RegieSchedule } from "@/components/event-pass/regie-forms";
import { flyerTallies, flyerPrizeBoard } from "@/lib/event-pass/flyer-data";

export default async function DrawControlPage() {
  const profile = await requireRole("team", "admin");
  if (!hasServiceKey()) notFound();
  const [locale, t, labels, regie, state, pool] = await Promise.all([
    getLocale(), getTranslations("EventPassFlyer"), getTranslations("EventPass"), getTranslations("EventPassRegie"),
    readRegie(), rounds({ staff: true }),
  ]);
  const [boards, counts] = await Promise.all([
    Promise.all(pool.map(async round => ({ round, prizes: await flyerPrizeBoard(round) }))),
    flyerTallies(pool).catch(() => null),
  ]);
  const publicServer = passConfigured();
  const live = Boolean(state?.live && publicServer);
  const admin = profile.role === "admin";
  const [visit, eventId, eventList] = await Promise.all([
    getTranslations("EventPassVisit"), configuredVisitEvent(), admin ? getEvents(false) : Promise.resolve([]),
  ]);
  const eventDay = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "Europe/Berlin" });
  const initial = currentRegieForm(pool);
  const copy = { publish: t("publish"), hide: t("hide"), pending: t("pending"), error: t("unavailable") };
  const feedback = {
    idle: "", ok: regie("saved"), times: regie("timesInvalid"), locked: regie("timesLocked"),
    not_ready: regie("notReady"), unavailable: t("unavailable"),
  };
  const teamLabel = await getTranslations("Nav");
  return <div className="mx-auto max-w-3xl">
    <Link className="link mb-1 inline-flex min-h-11 items-center gap-2 text-sm" href="/team"><span aria-hidden>←</span>{teamLabel("teamTitle")}</Link>
    <div className="mb-6">
      <AreaHeader eyebrow={regie("eyebrow")} title={regie("title")} intro={regie("intro")}>
        <Link href="/team/messepass-test" className="btn-ghost min-h-11">{regie("testLink")}</Link>
      </AreaHeader>
    </div>
    <section className="mb-5 grid gap-2 rounded-xl border-2 border-ink bg-night-2 p-4">
      <h2 className="text-2xl">{regie("visibility")}</h2>
      <p className={`w-fit rounded-full border border-line px-3 py-1 text-sm font-black ${live ? "bg-ok/15 text-cream" : "bg-tint/10 text-cream/80"}`} role="status">{regie(live ? "live" : "closed")}</p>
      {!state && <p>{regie("migration")}</p>}
      {state && !publicServer && <p>{regie("serverOff")}</p>}
      {state && admin && <RegieLive active={state.live} canEnable={publicServer && pool.length === 2 && Boolean(eventId)}
        copy={{ turnOn: regie("activate"), turnOff: regie("pause"), confirm: regie("confirm"),
          pending: t("pending"), feedback }} />}
      {state && !admin && <p>{regie("adminOnly")}</p>}
    </section>
    {state && admin && <section className="mb-5 grid gap-3 rounded-xl border-2 border-ink bg-night-2 p-4">
      <VisitLinkForm key={eventId ?? "none"} initial={eventId} options={eventList.map(e => ({
        id: e.id, label: `${e.name} · ${eventDay.format(new Date(e.starts_at))}`,
      }))} copy={{
        title: visit("adminTitle"), placeholder: visit("adminPlaceholder"), save: visit("adminSave"),
        pending: t("pending"), ok: regie("saved"), unavailable: t("unavailable"), locked: visit("adminLocked"), hint: visit("adminHint"),
      }} />
    </section>}
    {state && admin && <section className="mb-5 grid gap-3 rounded-xl border-2 border-ink bg-night-2 p-4">
      <h2 className="text-2xl">{regie("schedule")}</h2>
      <p>{regie("scheduleHint")}</p>
      {initial ? <RegieSchedule key={JSON.stringify(initial)} initial={initial}
        locked={state.live || counts === null || counts.some(r => r.count > 0)} copy={{
          date: regie("date"), buckets: { early: labels("early"), late: labels("late") },
          fields: [regie("opens"), regie("cutoff"), regie("draw"), regie("ends")], save: regie("save"),
          pending: t("pending"), feedback, hint: regie("timesLocked"),
        }} /> : <p>{regie("timesInvalid")}</p>}
    </section>}
    <FlyerTally href={`/${locale}/team/messepass/lose`} copy={{
      title: t("tally"), total: regie("total"), early: labels("early"), late: labels("late"), disconnected: t("tallyDisconnected"),
    }} />
    {live && <FlyerQr href={`/${locale}/messepass`} copy={{ export: t("qrExport"), hint: t("qrHint"), failure: t("qrFailure") }} />}
    {state && pool.length > 0 && <DrawControl realLive={live} />}
    {boards.length > 0 && <section className="mt-6 grid gap-3 rounded-xl border-2 border-ink bg-night-2 p-4">
      <h2 className="text-3xl">{t("prizeAdmin")}</h2>
      <p>{t("prizeAdminHint")}</p>
      {boards.map(({ round, prizes }) => <div key={round.id} className="grid gap-2">
        <h3 className="font-bold">{labels(round.bucket)}</h3>
        {!prizes ? <p>{t("prizeSetup")}</p> : prizes.length === 0 ? <p>{labels("noPrize")}</p> :
          prizes.map(p => <FlyerPrizeToggle key={p.id} round={round.id} prize={p.id} name={p.name} visible={p.flyer_visible} copy={copy} />)}
      </div>)}
    </section>}
  </div>;
}
