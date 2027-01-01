import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import QRCode from "qrcode";
import { Link, redirect } from "@/i18n/navigation";
import { RehearsalReset } from "@/components/kasse/rehearsal-reset";
import { KasseDesk, type KasseMode } from "@/components/kasse/kasse-desk";
import { KasseRechner } from "@/components/kasse/kasse-rechner";
import { KasseGate, KasseLeave } from "@/components/kasse/kasse-gate";
import { kasseAccessStatus } from "@/lib/actions/kasse-access";
import { kasseState, kasseTierList } from "@/lib/actions/kasse";
import { ParkTimesForm } from "@/components/entry/park-times-form";
import { staffStationStatus } from "@/lib/actions/staff-station";
import { StaffStation } from "@/components/entry/staff-station";
import { DeskMonitor } from "@/components/entry/desk-monitor";
import { EntryConsole } from "@/components/entry/entry-console";
import { HallCounter } from "@/components/entry/hall-counter";
import { requireRole } from "@/lib/auth";
import { getEvent } from "@/lib/events";
import { entryWaitEnabled } from "@/lib/actions/entry-wait";
import { readDeskWaitEnabled } from "@/lib/desk-wait-data";
import { readEntry, readParkTimes } from "@/lib/entry-data";
import { HOMEPAGE_PRICES, kasseSuggestedPrices } from "@/lib/kasse";
import {publicMonitorPath} from "@/lib/monitor-remote";
import { entryApiUrl } from "@/lib/entry-state";
import { entryControllable, monitorDays } from "@/lib/monitor-days";
import { parkClock } from "@/lib/park-monitor";
import "@/app/entry-projection.css";
import "@/app/park-monitor.css";

export const metadata: Metadata = { robots: { index: false, follow: false } };
export default async function EntryControl({ params, searchParams }: PageProps<"/[locale]/team/einlass/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const { role, nickname } = await requireRole("team", "admin");
  const admin = role === "admin";
  const settings = await searchParams;
  const rehearsal = settings.probe === "1";
  // Jedes Gerät zeigt genau eine Aufgabe: Einlasssteuerung, Tageskassen-Steuerung oder Kassensystem
  // „verkauf“: Verkauf mit Ticketnummern pro Person, nur noch in der Probe (für später mit Sicherheitsmodul).
  // Das Kassensystem ist sonst ein Kassenrechner: nur Bargeld, nichts wird gespeichert.
  const legacySale = settings.tageskasse === "verkauf" && rehearsal;
  const view: KasseMode = settings.tageskasse === "steuerung" ? "control" : settings.tageskasse === "1" || legacySale ? "pos" : "entry";
  const desk = view !== "entry";
  // Einlasssteuerung und echte Tageskassen-Steuerung nur für Admins; das Team landet immer am Kassensystem (in der Probe auch an der Steuerung)
  if (!admin && (view === "entry" || view === "control" && !rehearsal)) redirect({ href: `/team/einlass/${id}?${rehearsal ? "probe=1&" : ""}tageskasse=1`, locale });
  const event = await getEvent(id);
  if (!event?.published) notFound();
  const t = await getTranslations("Entry");
  // Echte Tageskasse: Teammitglieder brauchen die Freigabe eines Admins (Probe und Admins nicht).
  // Fehlt 20261226090000_kasse_zugang.sql noch, bleibt alles wie vorher.
  const access = view === "pos" && !rehearsal && !admin ? await kasseAccessStatus(id).catch(() => null) : null;
  const locked = access !== null && !("error" in access && access.error === "missing") && !("state" in access && access.state === "unlocked");
  const [state, kasse, park, tiers] = await Promise.all([
    readEntry(id, rehearsal, true, desk).catch(() => null),
    kasseState({event:id,rehearsal,at:rehearsal?"12:00":null}).catch(() => ({error:"unavailable"} as const)),
    desk ? null : readParkTimes(id).then((times) => ({ times }), () => null),
    view === "pos" && !legacySale ? kasseTierList(id).catch(() => []) : [],
  ]);
  const digitalWait = await readDeskWaitEnabled(id,rehearsal);
  const entryDigital=await entryWaitEnabled(id,rehearsal);
  const staff = view==="pos" && !locked ? await staffStationStatus({event:id,rehearsal}) : null;
  const staffModeAvailable=staff!==null && !("error" in staff && staff.error==="missing");
  const tWait=await getTranslations("EntryWait");
  const endSeconds = parkClock(Date.parse(event.ends_at), event.timezone || "Europe/Berlin").seconds;
  const from = (key: string) => HOMEPAGE_PRICES.find((tier) => tier.key === key)!.from;
  const suggestion = { early: from("early"), regular: from("regular"), late: from("late"),
    ends: `${String(Math.floor(endSeconds / 3600)).padStart(2, "0")}:${String(Math.floor(endSeconds / 60) % 60).padStart(2, "0")}` };
  const base = `/${locale}/einlass/${id}`;
  const query = [rehearsal ? "probe=1" : "", desk ? "tageskasse=1" : ""].filter(Boolean).join("&");
  const screenUrl = `${base}?bildschirm=1${query ? `&${query}` : ""}`;
  // Derselbe QR-Code wie auf dem Monitor, damit die Vorschau stimmt
  const guestQr = desk || entryDigital ? null : await QRCode.toDataURL(`https://tracacon-app.sm-f98.workers.dev${base}${query ? `?${query}` : ""}`, { margin: 2, width: 480 });
  const watchQr=desk||rehearsal?null:await QRCode.toDataURL("https://tracacon-app.sm-f98.workers.dev"+publicMonitorPath(locale,id),{margin:4,width:480});
  const here = `/team/einlass/${id}`;
  const tab = (key: "admissionLane" | "deskControl" | "deskPos", active: boolean, params: string[]) => <Link aria-current={active ? "page" : undefined}
    className={`${active ? "btn-primary" : "btn-ghost"} min-h-11 text-center ${desk?"":"min-w-0 px-1 text-[13px] leading-tight sm:text-base"}`} href={`${here}${params.length ? `?${params.join("&")}` : ""}`}>{t(key)}</Link>;
  const probe = rehearsal ? ["probe=1"] : [];
  const gate = locked && <KasseGate event={id} initial={access && "state" in access ? access : { state: "none" }} practiceHref={`${here}?probe=1&tageskasse=1`} />;
  const leave = access && "state" in access && access.state === "unlocked" && <KasseLeave event={id} />;
  // Echte Tageskasse nur mit den freigegebenen Tageskassenpreisen des Events; Beispielpreise der Startseite nur in der Probe
  const livePrices = tiers.length > 0 && !("error" in kasse) && kasse.pricesConfirmed;
  const rechner = view === "pos" && !legacySale && !("error" in kasse) && (rehearsal || livePrices
    ? <KasseRechner eventId={id} rehearsal={rehearsal} tiers={tiers.length ? tiers : kasseSuggestedPrices(id)} examplePrices={!tiers.length} initial={kasse} entryDigital={entryDigital} simplified={staffModeAvailable} />
    : <p className="card border-danger font-bold" role="alert" data-testid="rechner-no-prices">{(await getTranslations("Rechner"))("pricesMissing")}</p>);
  const kasseDesk = gate || rechner || !("error" in kasse) && <KasseDesk key={`kasse-${id}-${view}-${rehearsal}`} eventId={id} rehearsal={rehearsal} initial={kasse} mode={view} user={nickname} digitalWait={digitalWait}/>;

  const deskParam = view === "control" ? "tageskasse=steuerung" : view === "pos" ? "tageskasse=1" : "";
  const liveView = view === "control" && !admin ? "tageskasse=1" : deskParam;
  const switchLink = <Link className="link inline-flex min-h-11 items-center text-sm" href={`${here}${rehearsal ? liveView ? `?${liveView}` : "" : `?probe=1${deskParam ? `&${deskParam}` : ""}`}`}>{t(rehearsal ? admin ? "toLive" : "toLiveDesk" : "toPractice")}</Link>;
  const logLink = admin && <Link className="link inline-flex min-h-11 items-center text-sm" href={`${here}/protokoll${rehearsal ? "?probe=1" : ""}`}>{t("staffLog")}</Link>;

  // The actual cash register is a focused workspace. Keep navigation, event/probe identity
  // and authorization visible, but put secondary shift/probe controls AFTER the sale.
  if (view === "pos" && !legacySale) return <div className="mx-auto w-full max-w-4xl space-y-2" data-testid="cashier-workspace">
    <div className="flex flex-wrap items-center justify-between gap-x-2">
      <Link href="/team/einlass" className="link inline-flex min-h-11 items-center gap-1 text-xs"><span aria-hidden>←</span>{t(admin ? "backEvents" : "backTeamEvents")}</Link>
      {switchLink}
    </div>
    <header className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-xl border border-line bg-night-2 px-2.5 py-1.5">
      <h1 className="text-xl font-extrabold">{t("deskPos")} <span className="text-sm font-bold normal-case text-cream/75">· {event.name}</span></h1>
      <p className={`rounded-full border border-line px-2 py-0.5 text-xs font-extrabold ${rehearsal ? "bg-sun/25" : "bg-brand/15"}`}>{t(rehearsal ? "practiceBadge" : admin ? "live" : "liveDesk")}</p>
    </header>
    {!rehearsal && !entryControllable(event, await requestTime()) && <p role="status" className="rounded-lg border-2 border-sun bg-sun/15 px-2 py-1 text-sm font-semibold">{t("tooEarly")}</p>}
    {(admin || rehearsal) && <nav className={`grid ${admin ? "grid-cols-3" : "grid-cols-2"} gap-1 rounded-lg border border-line bg-night-2 p-1 [&_a]:min-w-0 [&_a]:px-1 [&_a]:py-1 [&_a]:text-sm [&_a]:leading-tight`} aria-label={t("deviceChoice")}>
      {admin && tab("admissionLane", false, probe)}
      {tab("deskControl", false, [...probe, "tageskasse=steuerung"])}
      {tab("deskPos", true, [...probe, "tageskasse=1"])}
    </nav>}
    {!locked&&<StaffStation event={id} rehearsal={rehearsal} lane="desk"/>}
    {kasseDesk || <p className="card border-danger" role="alert">{(await getTranslations("Kasse"))("errors.unavailable")}</p>}
    {leave}
    {rehearsal && admin && <RehearsalReset event={id} />}
  </div>;

  return <div className="space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-x-3">
      <Link href="/team/einlass" className="link inline-flex min-h-11 items-center gap-2 text-sm"><span aria-hidden>←</span>{t(admin ? "backEvents" : "backTeamEvents")}</Link>
      {switchLink}
    </div>
    <header className={`rounded-xl border border-line bg-night-2 ${desk ? "px-3 py-1" : "px-3 py-2"}`}>
      <p className={`inline-flex rounded-full border border-line px-2 py-0.5 text-xs font-extrabold ${rehearsal ? "bg-sun/25 text-cream" : "bg-brand/15 text-cream"}`}>
        {t(rehearsal ? "practiceBadge" : admin ? "live" : "liveDesk")}
      </p>
      {desk
        ? <h1 className="text-xl font-extrabold">{t(view === "control" ? "deskControl" : "deskPos")} <span className="text-sm font-bold text-cream/75">· {event.name}</span></h1>
        : <><h1 className="text-xl font-extrabold">{t("title")} <span className="text-sm font-bold text-cream/75">· {event.name}</span></h1>
        <p className="text-xs text-cream/75">{t(rehearsal ? "practiceHelp" : "liveHelp")}</p></>}
      {desk && rehearsal && admin && <RehearsalReset event={id} />}
    </header>
    {!rehearsal && !entryControllable(event, await requestTime()) && <p role="status" className="rounded-xl border-2 border-sun bg-sun/15 px-4 py-3 text-sm font-semibold">{t("tooEarly")}</p>}
    {(admin || rehearsal) && <nav className={`grid ${admin ? "grid-cols-3" : "grid-cols-2"} gap-1 rounded-xl border border-line bg-night-2 p-1`} aria-label={t("deviceChoice")}>
      {admin && tab("admissionLane", view === "entry", probe)}
      {tab("deskControl", view === "control", [...probe, "tageskasse=steuerung"])}
      {tab("deskPos", view === "pos", [...probe, "tageskasse=1"])}
    </nav>}
    {view === "control" && <p className="text-xs text-cream/75">{t("deskControlHelp")}</p>}
    {view === "control" && <Link className="btn-ghost min-h-11 inline-flex" href={`/team/einlass/${id}/warteliste${rehearsal?"?probe=1":""}`}>{tWait("scannerTitle")}</Link>}
    {!desk && <EntryConsole key={`entry-${id}-${rehearsal}`} entryDigital={entryDigital} initial={state} statusUrl={`${base}/status?team=1${rehearsal ? "&probe=1" : ""}`} screenUrl={screenUrl}
      setup={{ ...monitorDays(event, locale), eventId: id, eventName: event.name, times: park?.times ?? null, rehearsal, guestQr, watchQr }}
      occupancy={<HallCounter event={id} rehearsal={rehearsal} admin={admin} />}
      scanner={<Link className="btn-ghost min-h-11 px-2 text-sm" href={`/team/einlass/${id}/warteliste${rehearsal?"?probe=1":""}`}>{tWait("scannerTitle")}</Link>}
      after={<><ParkTimesForm eventId={id} saved={park?.times ?? null} ready={park !== null} suggestion={suggestion} />{logLink}{rehearsal && admin && <RehearsalReset event={id} />}</>} />}
    {view === "pos" && <div className="mx-auto w-full max-w-2xl space-y-2">{leave}{!locked&&<StaffStation event={id} rehearsal={rehearsal} lane="desk"/>}{kasseDesk || <p className="card border-danger" role="alert">{(await getTranslations("Kasse"))("errors.unavailable")}</p>}</div>}
    {view === "control" && <div className="grid items-start gap-2 lg:grid-cols-2 lg:gap-4">
      <div className="min-w-0 space-y-2">{kasseDesk || <p className="card border-danger" role="alert">{(await getTranslations("Kasse"))("errors.unavailable")}</p>}</div>
      <DeskMonitor key={`desk-${rehearsal}`} url={screenUrl} setup={{ eventId: id, eventName: event.name, rehearsal, digitalWait, issueWindow: { starts: Date.parse(event.starts_at)-4*3600_000, ends: Date.parse(event.ends_at) } }} initial={state}
        statusUrl={rehearsal ? `${base}/status?probe=1&tageskasse=1` : entryApiUrl(id, true)} />
    </div>}
    {view === "control" && logLink}
  </div>;
}

async function requestTime() { return Date.now(); }
