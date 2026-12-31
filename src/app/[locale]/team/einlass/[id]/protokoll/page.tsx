import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AreaHeader } from "@/components/area-navigation";
import { Link } from "@/i18n/navigation";
import { staffLog } from "@/lib/actions/kasse";
import { requireRole } from "@/lib/auth";
import { getEvent } from "@/lib/events";
import { euro } from "@/lib/kasse";
import { STAFF_LOG_PAGE, type StaffLogEntry } from "@/lib/staff-log";

export const metadata: Metadata = { robots: { index: false, follow: false } };
const AREAS = [null, "kasse", "einlass"] as const;

/** Protokoll: welches Konto war an Tageskasse und Einlass tätig (nur Admins) */
export default async function StaffLogPage({ params, searchParams }: PageProps<"/[locale]/team/einlass/[id]/protokoll">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  await requireRole("admin");
  const query = await searchParams;
  const rehearsal = query.probe === "1";
  const area = AREAS.find((a) => a === query.bereich) ?? null;
  const user = typeof query.konto === "string" && /^[0-9a-f-]{36}$/i.test(query.konto) ? query.konto : null;
  const before = Number(query.vor) > 0 && Number.isSafeInteger(Number(query.vor)) ? Number(query.vor) : null;
  const event = await getEvent(id);
  if (!event?.published) notFound();
  const [t, kasse, log] = await Promise.all([getTranslations("StaffLog"), getTranslations("Kasse"),
    staffLog({ event: id, rehearsal, area, user, before }).catch(() => ({ error: "unavailable" }))]);

  const here = `/team/einlass/${id}/protokoll`;
  const url = (next: { probe?: boolean; bereich?: string | null; konto?: string | null; vor?: number | null }) => {
    const p = new URLSearchParams();
    if (next.probe ?? rehearsal) p.set("probe", "1");
    const a = next.bereich === undefined ? area : next.bereich, k = next.konto === undefined ? user : next.konto;
    if (a) p.set("bereich", a);
    if (k) p.set("konto", k);
    if (next.vor) p.set("vor", String(next.vor));
    return p.size ? `${here}?${p}` : here;
  };
  const time = new Intl.DateTimeFormat(locale, { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" });
  const day = new Intl.DateTimeFormat(locale, { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit" });
  const stamp = (at: string) => `${day.format(new Date(at))} ${time.format(new Date(at))}`;
  const pill = (active: boolean) => `${active ? "btn-primary" : "btn-ghost"} min-h-11 px-3`;
  const text = (e: StaffLogEntry) => {
    const from = e.detail?.from;
    const key = e.action === "call" && from && e.number && from < e.number ? "callRange" : e.action;
    return t.has(`actions.${key}`) ? t(`actions.${key}`, {
      number: e.number ?? 0, from: from ?? 0, persons: e.detail?.persons ?? 0, total: euro(e.detail?.cents ?? 0, locale),
      method: kasse(e.detail?.method === "karte" ? "methods.karte" : "methods.bar"), reason: e.detail?.reason ?? "–",
      minutes: e.detail?.minutes ?? 0, count: e.detail?.count ?? 0, name: e.detail?.name ?? "?",
    }) : e.action;
  };

  return <div className="mx-auto max-w-3xl space-y-5">
    <Link className="link inline-flex min-h-11 items-center gap-2 text-sm" href={`/team/einlass/${id}${rehearsal ? "?probe=1" : ""}`}><span aria-hidden>←</span>{t("back")}</Link>
    <AreaHeader title={t("title")} intro={t("intro")} />
    <p className="font-bold">{event.name}</p>
    <nav className="flex flex-wrap gap-2" aria-label={t("filterArea")}>
      {[false, true].map((probe) => <Link key={String(probe)} aria-current={probe === rehearsal ? "page" : undefined} className={pill(probe === rehearsal)} href={url({ probe, konto: null })}>{t(probe ? "practice" : "live")}</Link>)}
      <span aria-hidden className="w-2" />
      {AREAS.map((a) => <Link key={a ?? "alle"} aria-current={a === area ? "page" : undefined} className={pill(a === area)} href={url({ bereich: a })}>{t(a ?? "all")}</Link>)}
    </nav>
    {"error" in log ? <p className="card border-danger" role="alert">{t("missing")}</p> : <>
      <section className="space-y-2">
        <h2 className="text-xl font-extrabold">{t("people")}</h2>
        {!log.people.length && <p className="card">{t("empty")}</p>}
        <ul className="grid gap-2 sm:grid-cols-2" data-testid="log-people">
          {log.people.map((p) => {
            const active = user !== null && p.id === user;
            const inner = <>
              <strong className="block text-lg">{p.name}</strong>
              <span className="block text-sm">{t("person", { from: stamp(p.first), to: stamp(p.last) })}</span>
              <span className="block text-sm text-cream/75">{t("personSales", { sales: p.sales, total: euro(p.cents, locale) })} · {t("personActions", { count: p.actions })}</span>
            </>;
            return <li key={p.id ?? p.name}>{p.id
              ? <Link aria-current={active ? "true" : undefined} className={`card block h-full ${active ? "border-brand-ink" : ""}`} href={url({ konto: active ? null : p.id })}>{inner}</Link>
              : <div className="card h-full">{inner}</div>}</li>;
          })}
        </ul>
        {user && <Link className="link inline-flex min-h-11 items-center text-sm" href={url({ konto: null })}>{t("everyone")}</Link>}
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-extrabold">{t("entries")}</h2>
        {!log.entries.length && <p className="card">{t("empty")}</p>}
        {log.entries.length > 0 && <ul className="card divide-y divide-line !py-1" data-testid="log-entries">
          {log.entries.map((e) => <li key={e.id} className="py-2.5">
            <p className="font-semibold">{text(e)}</p>
            <p className="text-sm text-cream/75"><strong className="text-cream">{e.name ?? t("automatic")}</strong> · {stamp(e.at)} · {t(e.area)}</p>
          </li>)}
        </ul>}
        <div className="flex flex-wrap gap-2">
          {before && <Link className="btn-ghost min-h-11" href={url({})}>{t("newest")}</Link>}
          {log.entries.length === STAFF_LOG_PAGE && <Link className="btn-ghost min-h-11" href={url({ vor: log.entries.at(-1)!.id })}>{t("older")}</Link>}
        </div>
      </section>
    </>}
  </div>;
}
