import { dealerChallengeEnabled } from "@/lib/event-feature-availability";
import { InlineIcon } from "@/components/area-icons";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { PRICE_CHECK_HREF } from "@/components/add-choices";
import { requireProfile } from "@/lib/auth";
import { passPublic } from "@/lib/event-pass/data";
import { linkedVisitEvent } from "@/lib/event-pass/physical-visit";
import { STATION_CODE_PATTERN, type StationView } from "@/lib/stations-shared";
import { createClient } from "@/lib/supabase/server";
import { DealerChallengeCard } from "@/components/dealer-challenge-card";
import type { ChallengeProgress } from "@/lib/dealer-challenge";
import { formatStationDisplayName } from "@/lib/event-floor-plan";

export async function generateMetadata({ params }: PageProps<"/[locale]/stationen/[code]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Stations" });
  return { title: t("title"), robots: { index: false } };
}

/** Ergebnis nach dem Scan einer Messe-Station: Belohnung, Stempelkarte, nächste Schritte */
export default async function StationPage({ params, searchParams }: PageProps<"/[locale]/stationen/[code]">) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  await requireProfile();
  if (!STATION_CODE_PATTERN.test(code)) redirect({ href: "/stationen?fehler=station_invalid", locale });
  const fresh = (await searchParams).neu === "1";
  const supabase = await createClient();
  const [{ data }, { data: challengeData }] = await Promise.all([
    supabase.rpc("event_station_status", { p_code: code }),
    supabase.rpc("dealer_challenge_progress", { p_code: code }),
  ]);
  const s = data as StationView | null;
  const challenge = challengeData as ChallengeProgress | null;
  if (challenge && !dealerChallengeEnabled(challenge.event_id)) return redirect({ href: "/stationen?fehler=station_closed", locale });
  if (!s) return redirect({ href: "/stationen?fehler=station_invalid", locale });
  const t = await getTranslations("Stations");
  const done = s.stamps.filter((x) => x.done).length;
  const all = s.stamps.length > 0 && done === s.stamps.length;

  return (
    <div className="mx-auto max-w-md space-y-4">
      <div className="card space-y-2 text-center">
        <p className="text-5xl" aria-hidden>{s.golden && s.preis ? <InlineIcon name="ticket" /> : fresh ? "🎉" : <InlineIcon name="done" />}</p>
        <h1 className="text-2xl font-bold">{s.golden && s.preis ? t("goldenTitle") : fresh ? t("doneTitle") : t("againTitle")}</h1>
        <p className="font-semibold">{formatStationDisplayName(s.name, challenge?.stand_nr)}</p>
        {s.golden && s.preis && <p className="rounded-xl border-2 border-brand bg-brand/10 p-3 font-bold">{s.preis}</p>}
        {s.scans > 0 && <p>{t("scans", { count: s.scans })}</p>}
        {s.abzeichen && (
          <p>
            <InlineIcon name="medal" /> {t("badge", { name: s.abzeichen })}{" "}
            <Link href="/profil?tab=abzeichen" className="underline">{t("badgeLink")}</Link>
          </p>
        )}
      </div>

      {challenge && (
        <DealerChallengeCard board={challenge} eventId={challenge.event_id} signedIn canApply={false} highlight={challenge.stand_nr} />
      )}

      {s.stamps.length > 0 && (
        <section className="card space-y-3">
          <h2 className="font-semibold">{t("rallyTitle", { done, total: s.stamps.length })}</h2>
          <ul className="grid grid-cols-2 gap-2">
            {s.stamps.map((x) => (
              <li key={x.name} className={`rounded-xl border-2 p-2 text-center text-sm ${x.done ? "border-brand bg-brand/10 font-semibold" : "border-line text-cream/60"}`}>
                <span aria-hidden>{x.done ? <InlineIcon name="done" /> : <InlineIcon name="square" />}</span> {x.name}
              </li>
            ))}
          </ul>
          <p className="text-sm">{all ? t("rallyDone") : t("rallyOpen")}</p>
        </section>
      )}

      <div className="flex flex-wrap gap-3">
        <Link href={PRICE_CHECK_HREF} className="btn-primary">{t("toPriceCheck")}</Link>
        {((await linkedVisitEvent()) || (await passPublic())) && <Link href="/messepass" className="btn-ghost">{t("toPass")}</Link>}
      </div>
    </div>
  );
}
