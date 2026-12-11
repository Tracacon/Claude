import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { requireProfile } from "@/lib/auth";
import { withdrawDealerChallenge } from "@/lib/actions/dealer-challenge";
import { dealerAvatarUrl, type MyChallengeEntry } from "@/lib/dealer-challenge";
import { getEvent } from "@/lib/events";
import { FLOOR_DEALERS } from "@/lib/event-floor-plan";
import { hasDasKHallPlan } from "@/lib/event-hall-plan";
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
  const profile = await requireProfile();
  const e = await getEvent(id);
  if (!e || !hasDasKHallPlan(e)) notFound();
  const t = await getTranslations("DealerChallenge");
  const supabase = await createClient();
  const { data } = await supabase.rpc("dealer_challenge_mine", { p_event: id });
  const mine = data as MyChallengeEntry | null;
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
      ) : (
        <>
          {mine && <h2 className="font-semibold">{t("changeTitle")}</h2>}
          <ApplyForm
            eventId={id}
            userId={profile.id}
            stands={FLOOR_DEALERS}
            initial={{ stand: mine?.stand_nr ?? null, name: mine?.display_name ?? "", avatarUrl: mine ? dealerAvatarUrl(mine.avatar) : null }}
          />
        </>
      )}
    </div>
  );
}
