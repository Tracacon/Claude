import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/auth";
import { DrawControl } from "@/components/event-pass/draw-control";
import { FlyerQr } from "@/components/event-pass/flyer-qr";
import { FlyerTally } from "@/components/event-pass/flyer-tally";
import { FlyerPrizeToggle } from "@/components/event-pass/flyer-prize-toggle";
import { passConfigured, rounds } from "@/lib/event-pass/data";
import { flyerPrizeBoard } from "@/lib/event-pass/flyer-data";

export default async function DrawControlPage() {
  await requireRole("team", "admin");
  if (!passConfigured()) notFound();
  const [locale, t, labels, pool] = await Promise.all([
    getLocale(), getTranslations("EventPassFlyer"), getTranslations("EventPass"), rounds(),
  ]);
  const boards = await Promise.all(pool.map(async round => ({ round, prizes: await flyerPrizeBoard(round) })));
  const copy = { publish: t("publish"), hide: t("hide"), pending: t("pending"), error: t("unavailable") };
  return <div className="mx-auto max-w-3xl">
    <FlyerTally href={`/${locale}/team/messepass/lose`} copy={{
      title: t("tally"), early: labels("early"), late: labels("late"), disconnected: t("tallyDisconnected"),
    }} />
    <FlyerQr href={`/${locale}/messepass`} copy={{ export: t("qrExport"), hint: t("qrHint"), failure: t("qrFailure") }} />
    <DrawControl />
    {boards.length > 0 && <section className="mt-6 grid gap-3 rounded-xl border-2 border-ink bg-night-2 p-4">
      <h2 className="text-3xl">{t("prizeAdmin")}</h2>
      <p>{t("prizeAdminHint")}</p>
      {boards.map(({ round, prizes }) => <div key={round.id} className="grid gap-2">
        <h3 className="font-bold">{labels(round.bucket)}</h3>
        {!prizes ? <p>{t("prizeSetup")}</p> : prizes.length === 0 ? <p>{labels("noPrize")}</p> :
          prizes.map(p => <FlyerPrizeToggle key={p.id} round={round.id} prize={p.id} name={p.name} visible={p.flyer_visible} copy={copy} />)}
      </div>)}
    </section>}
  </div>;
}
