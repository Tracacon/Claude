import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { requireRole } from "@/lib/auth";
import { getEvent } from "@/lib/events";
import { eventWhen } from "@/lib/event-format";
import { hasDasKHallPlan } from "@/lib/event-hall-plan";
import { createClient } from "@/lib/supabase/server";
import { getChallengeBoard } from "@/lib/dealer-challenge-data";
import { hasServiceKey, serviceClient } from "@/lib/service";
import { EVENT_SLUG } from "@/lib/event-pass/model";
import { passConfigured, rounds } from "@/lib/event-pass/data";
import { reviewEventLinks, reviewStands } from "@/lib/event-review";
import type { StandInfoRow } from "@/lib/stand-infos";

export const metadata = { robots: { index: false } };

// Nur Summen und Schalter. Keine Stationscodes, Ticketnummern oder Besucherdaten ausgeben.
async function passSummary(id: string) {
  if (!hasServiceKey()) return null;
  try {
    const service = serviceClient();
    const [ops, slots, stations] = await Promise.all([
      service.from("event_pass_ops").select("source_event_id,live").eq("event_slug", EVENT_SLUG).maybeSingle(),
      rounds({ staff: true, reportFailure: true }),
      service.from("event_stations").select("id", { count: "exact", head: true }).eq("event_slug", EVENT_SLUG).eq("active", true),
    ]);
    if (ops.error || stations.error) return null;
    const linked = ops.data?.source_event_id === id;
    return {linked, live: linked && passConfigured() && ops.data?.live === true, count: stations.count ?? 0, slots: slots.length};
  } catch { return null; }
}

export default async function ReviewPage({params}: PageProps<"/[locale]/team/termine/[id]/probe">) {
  const {locale,id} = await params;
  setRequestLocale(locale);
  const { role } = await requireRole("team", "admin");
  const e = await getEvent(id);
  if (!e?.published) notFound();
  const t = await getTranslations("ShowCheck");
  const plan = hasDasKHallPlan(e);
  const links = reviewEventLinks(e);
  const db = await createClient();
  const [accounts, challenge, pass] = await Promise.all([
    plan ? db.rpc("event_stand_infos", {p_event:id}) : null,
    plan ? getChallengeBoard(id) : null,
    plan ? passSummary(id) : null,
  ]);
  const known = !!accounts && !accounts.error && Array.isArray(accounts.data);
  const stands = plan ? reviewStands(known ? accounts!.data as StandInfoRow[] : [], challenge?.dealers.map(d => d.stand_nr) ?? []) : [];
  const linked = stands.filter(s => s.nickname).length;
  return <section className="space-y-4">
    <Link href="/team/termine" className="link">← {t("back")}</Link>
    <div><p className="kicker">{t("title")}</p><h1 className="text-2xl">{e.name}</h1><p>{eventWhen(e,locale)}</p></div>
    <div className="card space-y-3">
      <p>{t("info")}</p>
      <p>{t("cards",{count:Number(e.listing_count)})}</p>
      <h2 className="text-xl">{t("compare")}</h2>
      {links.reference && <p>{t("reference", {city:links.reference.city, date:links.reference.date.split("-").reverse().join(".")})}</p>}
      {links.mismatch && <p className="font-bold" role="alert">{t("mismatch")}</p>}
      <p className="text-sm">{t("compareHint")}</p>
      <div className="flex flex-wrap gap-2">
        <Link className="btn-primary" href={`/termine/${id}`}>{t("visit")}</Link>
        <a href="https://www.tracacon.de/" target="_blank" rel="noopener noreferrer" className="btn-ghost">{t("homepage")}</a>
        {links.page ? <a href={links.page} target="_blank" rel="noopener noreferrer" className="btn-ghost">{t("odoo")}</a> : <span>{t("noPage")}</span>}
        {links.tables && <a href={links.tables} target="_blank" rel="noopener noreferrer" className="btn-ghost">{t("tables")}</a>}
        {links.ticket ? <a href={links.ticket} target="_blank" rel="noopener noreferrer" className="btn-ghost">{t("ticket")}</a> : <span>{e.ticket_url ? t("reviewTicket") : t("noTicket")}</span>}
        {plan && process.env.RUNDGANG_TEST === "1" && <Link className="btn-ghost" href={`/termine/${id}/rundgang`}>{t("tour")}</Link>}
        <Link className="btn-ghost" href="/team/einlass">{t(role === "admin" ? "door" : "desk")}</Link>
      </div>
    </div>
    {plan && <>
      <div className="card space-y-2">
        <h2 className="text-xl">{t("pass")}</h2>
        {!pass ? <p>{t("unavailable")}</p> : !pass.linked ? <p>{t("notLinked")}</p> : <>
          <p>{t("stations",{count:pass.count,slots:pass.slots})}</p>
          <p>{pass.live ? t("live") : t("notLive")}</p>
        </>}
        <p>{challenge ? t("challenge",{count:challenge.dealers.length}) : t("unavailable")}</p>
        <div className="flex flex-wrap gap-3">
          <Link className="link" href="/team/stationen">{t("stationLink")}</Link>
          <Link className="link" href="/team/messepass-test">{t("test")}</Link>
          {hasServiceKey() && <Link className="link" href="/team/messepass">{t("pass")}</Link>}
        </div>
      </div>
      <section className="card space-y-3">
        <h2 className="text-xl">{t("stands")}</h2>
        <p>{known ? t("linked",{count:linked,total:stands.length}) : t("unavailable")}</p>
        <Link className="link" href="/team/haendler">{t("dealers")}</Link>
        <ul className="divide-y divide-cream/20">{stands.map(s=>
          <li key={s.nr} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
            <Link href={`/termine/${id}?stand=${s.nr}#hallenplan`} className="link break-words">{s.label} · {s.name}</Link>
            <span className="break-all text-sm">{!known ? "–" : s.ambiguous ? t("ambiguous") : s.nickname ? "@"+s.nickname : t("noProfile")}{s.participating && " · "+t("badge")}</span>
          </li>)}</ul>
      </section>
    </>}
  </section>;
}
