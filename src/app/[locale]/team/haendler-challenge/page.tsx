/* eslint-disable @next/next/no-img-element -- Händlerbilder aus dem Speicher der App (Vorlagen mit befristetem Link) */
import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { requireRole } from "@/lib/auth";
import { reviewDealerChallenge } from "@/lib/actions/dealer-challenge";
import { DEALER_TEMPLATE_BUCKET, dealerAvatarUrl } from "@/lib/dealer-challenge";
import { createClient } from "@/lib/supabase/server";
import { standLabel } from "@/lib/event-floor-plan";
import { ChallengeBonusForm } from "./bonus-form";

type Entry = {
  id: string; event_id: string; user_id: string; stand_nr: number; display_name: string; avatar_id: string; template_id: string;
  status: "pending" | "approved" | "rejected"; consent_at: string; created_at: string;
  events: { name: string } | null; profiles: { nickname: string | null } | null;
};

export async function generateMetadata({ params }: PageProps<"/[locale]/team/haendler-challenge">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "DealerChallenge" });
  return { title: t("teamTitle"), robots: { index: false } };
}

/** Team: Anmeldungen zur Händler-Challenge prüfen, freigeben, Legetrick-Vorlagen herunterladen */
export default async function TeamDealerChallengePage({ params }: PageProps<"/[locale]/team/haendler-challenge">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const profile = await requireRole("team", "admin");
  const t = await getTranslations("DealerChallenge");
  const format = await getFormatter();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("dealer_challenge_entries")
    .select("id, event_id, user_id, stand_nr, display_name, avatar_id, template_id, status, consent_at, created_at, events(name), profiles!dealer_challenge_entries_user_id_fkey(nickname)")
    .order("created_at", { ascending: false });
  if (error) console.error("dealer_challenge_entries", error.message);
  const bonusEvents = profile.role === "admin"
    ? await supabase.from("events").select("id, name, dealer_challenge_scan_bonus")
        .gte("ends_at", new Date().toISOString()).order("starts_at", { ascending: true })
    : null;
  const entries = (data ?? []) as unknown as Entry[];
  // Vorlagen liegen privat: befristete Links (1 Stunde) zum Ansehen und Herunterladen
  const paths = entries.map((e) => `${e.user_id}/${e.template_id}.jpg`);
  const { data: signed } = paths.length
    ? await supabase.storage.from(DEALER_TEMPLATE_BUCKET).createSignedUrls(paths, 3600, { download: true })
    : { data: [] };
  const templateUrl = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  const when = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{t("teamTitle")}</h1>
        <p className="text-sm text-cream/70">{t("teamIntro")}</p>
        <Link href="/team/stationen" className="link text-sm">{t("teamToStations")}</Link>
      </div>

      {bonusEvents && (
        <section className="card space-y-3" aria-labelledby="challenge-bonus-title">
          <div>
            <h2 id="challenge-bonus-title" className="text-lg font-bold">{t("bonusTeamTitle")}</h2>
            <p className="text-sm text-cream/70">{t("bonusTeamHint")}</p>
          </div>
          {bonusEvents.error ? <p className="text-sm text-cream/80">{t("bonusLoadError")}</p>
            : bonusEvents.data?.length ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {bonusEvents.data.map((event) => (
                  <ChallengeBonusForm key={event.id} event={event.id} name={event.name} scans={event.dealer_challenge_scan_bonus} />
                ))}
              </div>
            ) : <p className="text-sm text-cream/80">{t("bonusNoEvents")}</p>}
        </section>
      )}

      {entries.length === 0 ? (
        <p className="card text-sm text-cream/70">{t("teamEmpty")}</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {entries.map((e) => {
            const tpl = templateUrl.get(`${e.user_id}/${e.template_id}.jpg`);
            return (
              <li key={e.id} className={`card space-y-2 ${e.status === "rejected" ? "opacity-60" : ""}`}>
                <div className="flex items-center gap-3">
                  <img src={dealerAvatarUrl(`${e.user_id}/${e.avatar_id}.jpg`)} alt="" className="size-16 rounded-full border-2 border-brand object-cover" />
                  <div className="min-w-0">
                    <h2 className="font-semibold">{t("dealerLabel", { nr: standLabel(e.stand_nr), name: e.display_name })}</h2>
                    <p className="text-xs text-cream/70">{e.events?.name} · @{e.profiles?.nickname}</p>
                    <p className="text-xs font-semibold">{t(`teamStatus_${e.status}`)}</p>
                  </div>
                </div>
                <p className="text-xs text-cream/60">{t("teamConsent", { when: when(e.consent_at) })}</p>
                <div className="flex flex-wrap gap-2">
                  {e.status !== "approved" && (
                    <form action={reviewDealerChallenge}>
                      <input type="hidden" name="id" value={e.id} />
                      <input type="hidden" name="approve" value="1" />
                      <button className="btn-primary">{t("approve")}</button>
                    </form>
                  )}
                  {e.status !== "rejected" && (
                    <form action={reviewDealerChallenge}>
                      <input type="hidden" name="id" value={e.id} />
                      <input type="hidden" name="approve" value="0" />
                      <button className="btn-ghost">{t("reject")}</button>
                    </form>
                  )}
                  {tpl && <a href={tpl} className="btn-ghost">{t("template")}</a>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
