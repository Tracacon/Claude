import { InlineIcon } from "@/components/area-icons";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { googleAuthOrigin } from "@/lib/google-auth";
import { portalMode } from "@/lib/dealer-portal";
import { requireRole } from "@/lib/auth";
import { getEvent, getEvents } from "@/lib/events";
import { dealerOutreach, type DealerBookingRow } from "@/lib/dealer-outreach";
import { hasDasKHallPlan } from "@/lib/event-hall-plan";
import { FLOOR_DEALERS, standLabel } from "@/lib/event-floor-plan";
import { createClient } from "@/lib/supabase/server";
import { decideDealer } from "@/lib/actions/dealer-accounts";
import { BulkOutreach } from "./bulk-outreach";
import { InviteForm } from "./invite-form";

type Status = "pending" | "approved" | "rejected";
type Accounts = {
  bookings: DealerBookingRow[];
  invites: { code: string; name: string; nickname: string | null; created_at: string }[];
  approvals?: { user_id: string; name: string; nickname: string | null; status: Status; source: "request" | "booking" | "invite" | "odoo" }[];
};
type Pending = {
  user_id: string; event_id: string; event: string; nickname: string | null;
  name: string; note: string | null; created_at: string; booking: string | null;
};

/** Knopf fürs Team: freigeben, ablehnen oder Freigabe zurücknehmen */
function Decide({ user, event, approve, label }: { user: string; event: string; approve: boolean; label: string }) {
  return (
    <form action={decideDealer}>
      <input type="hidden" name="user" value={user} />
      <input type="hidden" name="event" value={event} />
      <input type="hidden" name="approve" value={approve ? "1" : "0"} />
      <button className={`min-h-11 w-full ${approve ? "btn-primary" : "btn-ghost"}`}>{label}</button>
    </form>
  );
}

export async function generateMetadata({ params }: PageProps<"/[locale]/team/haendler">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "DealerAccounts" });
  return { title: t("teamTitle"), robots: { index: false } };
}

/** Stand im DAS-K-Hallenplan zum Odoo-Kontakt der Buchung */
const standOf = (partner?: number | null) => (partner ? FLOOR_DEALERS.find((d) => d.odoo === partner)?.nr ?? null : null);

async function appOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Team: offene Anträge freigeben, Händler je Messe (Tischbuchungen aus Odoo als Hinweis), Einladungslinks */
export default async function TeamDealerAccountsPage({ params }: PageProps<"/[locale]/team/haendler">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole("team", "admin");
  const [t, outreach, errors] = await Promise.all([getTranslations("DealerAccounts"), getTranslations("DealerOutreach"), getTranslations("Errors")]);
  const supabase = await createClient();
  const events = await getEvents(false, 10);
  const tp = await getTranslations("DealerPortal");
  const mode = portalMode();
  const origin = mode === "active" ? googleAuthOrigin() : await appOrigin();
  const { data: pendingData, error: pendingError } = await supabase.rpc("team_dealer_requests");
  if (pendingError) console.error("team_dealer_requests", pendingError.message);
  const pending = Array.isArray(pendingData) ? (pendingData as Pending[]) : [];
  const rows = await Promise.all(events.map(async (e) => {
    const [{ data, error }, detail] = await Promise.all([
      supabase.rpc("team_dealer_accounts", { p_event: e.id }),
      getEvent(e.id),
    ]);
    if (error) console.error("team_dealer_accounts", error.message);
    return { e, failed: Boolean(error || !data), hasPlan: Boolean(detail && hasDasKHallPlan(detail)), a: (data as Accounts | null) ?? { bookings: [], invites: [] } };
  }));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{t("teamTitle")}</h1>
        <p className="text-sm text-cream/70">{mode === "off" ? t("teamIntro") : tp(mode === "preview" ? "teamPreview" : "teamLive")}</p>
        <Link href="/team/haendler-challenge" className="link inline-flex min-h-11 items-center text-sm">{t("toChallengeTeam")}</Link>
      </div>
      <section className="card space-y-3 border-sun" aria-labelledby="dealer-pending-title">
        <h2 id="dealer-pending-title" className="text-lg font-bold">{t("pendingTitle")}{!pendingError && ` (${pending.length})`}</h2>
        {pendingError ? <p role="alert" className="error">{errors("generic")}</p> : pending.length === 0 ? <p className="text-sm text-cream/70">{t("pendingEmpty")}</p> : (
          <ul className="space-y-3">
            {pending.map((r) => (
              <li key={`${r.user_id}-${r.event_id}`} className="space-y-1 rounded-xl border border-cream/20 p-2 text-sm">
                <p className="font-semibold [overflow-wrap:anywhere]">
                  {r.name}
                  {r.nickname && <> · <Link href={`/u/${r.nickname}`} className="link">@{r.nickname}</Link></>}
                </p>
                <p className="text-xs text-cream/70">{r.event}</p>
                <p className="text-xs">{r.booking ? <><InlineIcon name="done" /> {t("pendingBooking", { name: r.booking })}</> : <><InlineIcon name="warning" /> {t("pendingNoBooking")}</>}</p>
                {r.note && <p className="break-words text-cream/85">„{r.note}“</p>}
                <div className="grid gap-2 pt-2 min-[420px]:grid-cols-2 sm:flex">
                  <Decide user={r.user_id} event={r.event_id} approve label={t("approve")} />
                  <Decide user={r.user_id} event={r.event_id} approve={false} label={t("reject")} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      {rows.length === 0 && <p className="card text-sm text-cream/70">{t("noEvents")}</p>}
      {rows.map(({ e, a, failed, hasPlan }) => {
        const stands = hasPlan ? FLOOR_DEALERS : [];
        const { contacts, matchedStands, linked } = dealerOutreach(a.bookings, stands, standLabel);
        return (
          <section key={e.id} className="card space-y-3">
            <h2 className="text-lg font-bold [overflow-wrap:anywhere]">{e.name}</h2>
            {failed ? <p role="alert" className="error">{outreach("loadFailed")}</p> : (
              <>
                <ul className="space-y-1 text-sm">
                  {mode !== "off" && <li className="font-semibold">{tp("summary",{
                    linked:a.bookings.filter(b=>b.portal==="linked").length,
                    ready:a.bookings.filter(b=>b.portal==="preview").length,
                    review:a.bookings.filter(b=>b.portal!=="linked" && b.portal!=="preview").length
                  })}</li>}
                  <li>{outreach("bookingCount", { count: a.bookings.length })}</li>
                  <li>{outreach("accountCount", { matched: linked, unmatched: a.bookings.length - linked })}</li>
                  {hasPlan && <li>{outreach("planCount", { count: stands.length, matched: matchedStands })}</li>}
                </ul>
                <p className="text-xs text-cream/70">{outreach("countHint")}</p>
                <BulkOutreach event={e.name} contacts={contacts} portal={mode === "active"}
                  url={mode === "active" ? `${origin}/${locale}/haendler/start` : `${origin}/${locale}/weiter/haendler-${e.id}`} />
              </>
            )}
            {!failed && a.bookings.length > 0 && (
              <details>
              <summary className="link min-h-11 cursor-pointer py-3 text-sm font-bold">{outreach("bookingDetails")}</summary>
              <ul className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                {a.bookings.map((b, index) => (
                  <li key={`${b.odoo_partner_id ?? "booking"}-${index}`} className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-cream/15 p-2">
                    <span aria-hidden>{b.status === "approved" ? <InlineIcon name="done" /> : b.nickname ? <InlineIcon name="clock" /> : <InlineIcon name="square" />}</span>
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                      {b.name}
                      {mode !== "off" && <span className="block text-xs">{tp(`check_${b.portal ?? "unavailable"}`)}</span>}
                      {hasPlan && standOf(b.odoo_partner_id) && <span className="text-xs text-cream/60"> · {t("standShort", { nr: standLabel(standOf(b.odoo_partner_id)!) })}</span>}
                    </span>
                    {b.nickname && <Link href={`/u/${b.nickname}`} className="link max-w-full text-xs [overflow-wrap:anywhere]">@{b.nickname}</Link>}
                    {b.nickname && <span className="text-xs text-cream/60">{t(`status_${b.status ?? "none"}`)}</span>}
                    {b.user_id && !b.status && (mode === "off" || b.portal !== "preview") && <Decide user={b.user_id} event={e.id} approve label={t("approve")} />}
                  </li>
                ))}
              </ul>
              </details>
            )}
            {!failed && a.invites.length > 0 && (
              <div className="space-y-1">
                <h3 className="text-sm font-semibold">{t("invitesTitle")}</h3>
                <ul className="space-y-1 text-sm">
                  {a.invites.map((i) => (
                    <li key={i.code} className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-cream/15 p-2">
                      <span aria-hidden>{i.nickname ? <InlineIcon name="done" /> : <InlineIcon name="mail" />}</span>
                      <span>{i.name}</span>
                      {i.nickname ? (
                        <Link href={`/u/${i.nickname}`} className="link max-w-full text-xs [overflow-wrap:anywhere]">@{i.nickname}</Link>
                      ) : (
                        <span className="break-all text-xs text-cream/60">{`${origin}/${locale}/haendler/einladung/${i.code}`}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!failed && (a.approvals?.length ?? 0) > 0 && (
              <div className="space-y-1">
                <h3 className="text-sm font-semibold">{t("approvalsTitle")}</h3>
                <ul className="space-y-1 text-sm">
                  {a.approvals!.map((x) => (
                    <li key={x.user_id} className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-cream/15 p-2">
                      <span aria-hidden>{x.status === "approved" ? <InlineIcon name="done" /> : <InlineIcon name="close" />}</span>
                      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                        {x.name}
                        <span className="text-xs text-cream/60"> · {t(`status_${x.status}`)} · {t(`source_${x.source}`)}</span>
                      </span>
                      {x.nickname && <Link href={`/u/${x.nickname}`} className="link max-w-full text-xs [overflow-wrap:anywhere]">@{x.nickname}</Link>}
                      <Decide user={x.user_id} event={e.id} approve={x.status !== "approved"} label={x.status === "approved" ? t("revoke") : t("approve")} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!failed && <InviteForm eventId={e.id} origin={origin} locale={locale} />}
          </section>
        );
      })}
    </div>
  );
}
