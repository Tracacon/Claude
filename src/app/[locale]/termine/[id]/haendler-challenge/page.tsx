import { InlineIcon } from "@/components/area-icons";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { dealerChallengeEnabled } from "@/lib/event-feature-availability";
import { requireProfile } from "@/lib/auth";
import { withdrawDealerChallenge } from "@/lib/actions/dealer-challenge";
import { dealerAvatarUrl, type MyChallengeEntry } from "@/lib/dealer-challenge";
import { getEvent } from "@/lib/events";
import { FLOOR_DEALERS } from "@/lib/event-floor-plan";
import { hasDasKHallPlan } from "@/lib/event-hall-plan";
import type { DealerEvent } from "@/lib/profiles";
import { createClient } from "@/lib/supabase/server";
import { ApplyForm } from "./apply-form";

export async function generateMetadata({ params }: PageProps<"/[locale]/termine/[id]/haendler-challenge">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "DealerChallenge" });
  return { title: t("applyTitle"), robots: { index: false } };
}

/** Händler melden sich für die Challenge an: Stand, Charakterbild, Zustimmung. Nur Termine mit Hallenplan. */
export default async function DealerChallengeApplyPage({ params }: PageProps<"/[locale]/termine/[id]/haendler-challenge">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  if (!dealerChallengeEnabled(id)) notFound();
  const profile = await requireProfile();
  const e = await getEvent(id);
  if (!e || !hasDasKHallPlan(e)) notFound();
  const t = await getTranslations("DealerChallenge");
  const supabase = await createClient();
  const [{ data }, { data: dealerData }] = await Promise.all([
    supabase.rpc("dealer_challenge_mine", { p_event: id }),
    supabase.rpc("my_dealer_events"),
  ]);
  const mine = data as MyChallengeEntry | null;
  // Nur Händler dieses Termins (Tischbuchung mit gleicher E-Mail oder Einladung) und das Team
  const booking = ((dealerData ?? []) as DealerEvent[]).find((d) => d.event_id === id);
  const isTeam = profile.role === "team" || profile.role === "admin";
  // Stand aus der Tischbuchung: Odoo-Kontakt der Buchung → Stand im Hallenplan
  const bookedStand = booking?.odoo_partner_id ? FLOOR_DEALERS.find((d) => d.odoo === booking.odoo_partner_id)?.nr ?? null : null;
  const over = new Date(e.ends_at) <= new Date();

  return (
    <div className="mx-auto max-w-md space-y-4">
      <Link href={`/termine/${id}#haendler-challenge`} className="text-sm underline">← {e.name}</Link>
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">{t("applyTitle")}</h1>
        <p className="text-cream/85">{t("applyIntro")}</p>
      </div>

      {mine && (
        <section className="card space-y-2">
          <h2 className="font-semibold">{t("mineTitle")}</h2>
          <p className="text-sm">{t(`status_${mine.status}`)}</p>
          <form action={withdrawDealerChallenge}>
            <input type="hidden" name="event" value={id} />
            <button className="btn-ghost">{t("withdraw")}</button>
          </form>
          <p className="hint mt-0">{t("withdrawHint")}</p>
        </section>
      )}

      {over ? (
        <p className="card text-sm">{t("over")}</p>
      ) : !booking && !isTeam && !mine ? (
        <section className="card space-y-3 text-sm">
          <h2 className="font-semibold">{t("notDealerTitle")}</h2>
          <p>{t("notDealerText")}</p>
          <Link href="/haendler" className="btn-primary w-full">{t("notDealerAction")}</Link>
        </section>
      ) : (
        <>
          {mine && <h2 className="font-semibold">{t("changeTitle")}</h2>}
          {mine?.status === "approved" && (
            <p role="status" className="rounded-xl border-2 border-sun bg-sun/15 p-3 text-sm">
              <InlineIcon name="warning" /> {t("changeApprovedWarning")}
            </p>
          )}
          <ApplyForm
            eventId={id}
            userId={profile.id}
            stands={FLOOR_DEALERS}
            lockedStand={bookedStand}
            initial={{ stand: bookedStand ?? mine?.stand_nr ?? null, name: mine?.display_name ?? booking?.name.slice(0, 40) ?? "", avatarUrl: mine ? dealerAvatarUrl(mine.avatar) : null }}
          />
        </>
      )}
    </div>
  );
}
