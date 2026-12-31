/* eslint-disable @next/next/no-img-element -- Charakterbilder aus dem öffentlichen Speicher der App */
import { dealerChallengeEnabled } from "@/lib/event-feature-availability";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { standLabel, standPath } from "@/lib/event-floor-plan";
import { dealerAvatarUrl, type ChallengeBoard } from "@/lib/dealer-challenge";

/**
 * Händler-Challenge auf der Terminseite und nach dem Scan: alle teilnehmenden Händler als runde Charaktere,
 * gesammelte mit Haken, darüber der Fortschritt „X von Y“.
 */
export async function DealerChallengeCard({ board, eventId, signedIn, canApply, highlight }: {
  board: ChallengeBoard;
  eventId: string;
  signedIn: boolean;
  canApply: boolean;
  highlight?: number;
}) {
  if (!dealerChallengeEnabled(eventId)) return null;
  const t = await getTranslations("DealerChallenge");
  const total = board.dealers.length;
  const done = board.dealers.filter((d) => d.done).length;

  return (
    <section id="haendler-challenge" className="card scroll-mt-24 space-y-3">
      <div>
        <span className="kicker">{t("kicker")}</span>
        <h2 className="text-xl font-bold">{signedIn && total > 0 ? t("progress", { done, total }) : t("title")}</h2>
        <p className="text-sm text-cream/80">{board.complete ? t("complete") : t("intro")}</p>
      </div>

      {total > 0 ? (
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5">
          {[...board.dealers].sort((a, b) => standLabel(a.stand_nr) - standLabel(b.stand_nr)).map((d) => (
            <li key={d.stand_nr} className={`space-y-1 text-center text-xs ${d.stand_nr === highlight ? "font-bold" : ""}`}>
              <span className={`relative mx-auto block size-16 rounded-full border-4 ${d.done ? "border-brand" : "border-line"}`}>
                <img src={dealerAvatarUrl(d.avatar)} alt="" loading="lazy"
                  className={`size-full rounded-full object-cover ${signedIn && !d.done ? "opacity-60 grayscale" : ""}`} />
                {d.done && (
                  <span aria-hidden className="absolute -bottom-1 -right-1 grid size-6 place-items-center rounded-full bg-brand text-sm text-on-brand">✓</span>
                )}
              </span>
              <Link className="link block break-words" href={standPath(eventId, d.stand_nr)}>
                {t("dealerLabel", { nr: standLabel(d.stand_nr), name: d.name })}
              </Link>
              {signedIn && <span className="sr-only">{d.done ? t("collected") : t("open")}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-cream/70">{t("noneYet")}</p>
      )}

      {total > 0 && !board.complete && <p className="text-sm">{t("howTo")}</p>}
      {board.complete && (board.awarded_scans ?? 0) > 0 && (
        <p className="text-sm font-semibold">{t("bonusReceived", { scans: board.awarded_scans ?? 0 })}</p>
      )}
      {!board.complete && total > 0 && (board.bonus_scans ?? 0) > 0 && (
        <p className="text-sm font-semibold">{t("bonusAvailable", { scans: board.bonus_scans ?? 0 })}</p>
      )}
      {canApply && (
        <p className="text-sm">
          {t("dealerAsk")}{" "}
          <Link href={signedIn ? `/termine/${eventId}/haendler-challenge` : "/anmelden"} className="link font-semibold">{t("dealerApply")}</Link>
        </p>
      )}
    </section>
  );
}
