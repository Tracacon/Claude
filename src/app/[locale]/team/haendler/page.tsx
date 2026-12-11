import type { Metadata } from "next";
import { headers } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { requireRole } from "@/lib/auth";
import { getEvents } from "@/lib/events";
import { FLOOR_DEALERS } from "@/lib/event-floor-plan";
import { createClient } from "@/lib/supabase/server";
import { InviteForm } from "./invite-form";

type Accounts = {
  bookings: { name: string; nickname: string | null; odoo_partner_id?: number | null }[];
  invites: { code: string; name: string; nickname: string | null; created_at: string }[];
};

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

/** Team: Händler je Messe (aus den Tischbuchungen in Odoo), wer schon ein App-Konto hat, Einladungslinks */
export default async function TeamDealerAccountsPage({ params }: PageProps<"/[locale]/team/haendler">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole("team", "admin");
  const t = await getTranslations("DealerAccounts");
  const supabase = await createClient();
  const events = await getEvents(false, 10);
  const origin = await appOrigin();
  const rows = await Promise.all(events.map(async (e) => {
    const { data, error } = await supabase.rpc("team_dealer_accounts", { p_event: e.id });
    if (error) console.error("team_dealer_accounts", error.message);
    return { e, a: (data as Accounts | null) ?? { bookings: [], invites: [] } };
  }));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{t("teamTitle")}</h1>
        <p className="text-sm text-cream/70">{t("teamIntro")}</p>
        <Link href="/team/haendler-challenge" className="link text-sm">{t("toChallengeTeam")}</Link>
      </div>
      {rows.length === 0 && <p className="card text-sm text-cream/70">{t("noEvents")}</p>}
      {rows.map(({ e, a }) => {
        const linked = a.bookings.filter((b) => b.nickname).length;
        return (
          <section key={e.id} className="card space-y-3">
            <h2 className="font-semibold">{e.name}</h2>
            <p className="text-sm">{t("linkedCount", { linked, total: a.bookings.length })}</p>
            {a.bookings.length > 0 && (
              <ul className="grid gap-1 text-sm sm:grid-cols-2">
                {a.bookings.map((b) => (
                  <li key={b.name} className="flex items-center gap-2">
                    <span aria-hidden>{b.nickname ? "✅" : "⬜"}</span>
                    <span className="min-w-0 flex-1 break-words">
                      {b.name}
                      {standOf(b.odoo_partner_id) && <span className="text-xs text-cream/60"> · {t("standShort", { nr: standOf(b.odoo_partner_id)! })}</span>}
                    </span>
                    {b.nickname && <Link href={`/u/${b.nickname}`} className="link text-xs">@{b.nickname}</Link>}
                  </li>
                ))}
              </ul>
            )}
            {a.invites.length > 0 && (
              <div className="space-y-1">
                <h3 className="text-sm font-semibold">{t("invitesTitle")}</h3>
                <ul className="space-y-1 text-sm">
                  {a.invites.map((i) => (
                    <li key={i.code} className="flex flex-wrap items-center gap-2">
                      <span aria-hidden>{i.nickname ? "✅" : "✉️"}</span>
                      <span>{i.name}</span>
                      {i.nickname ? (
                        <Link href={`/u/${i.nickname}`} className="link text-xs">@{i.nickname}</Link>
                      ) : (
                        <span className="break-all text-xs text-cream/60">{`${origin}/${locale}/haendler/einladung/${i.code}`}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <InviteForm eventId={e.id} origin={origin} locale={locale} />
          </section>
        );
      })}
    </div>
  );
}
