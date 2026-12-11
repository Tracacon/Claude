import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

export async function VisitStations({ knownGuest }: { knownGuest: boolean }) {
  const t = await getTranslations("EventPassVisit");
  return <section id="messestationen" className="scroll-mt-24 rounded-2xl border-2 border-ink bg-night-2 p-4 sm:p-6">
    <h2 className="text-3xl">{t("stations")}</h2>
    <p className="mb-3">{t("stationIntro")}</p>
    <div className="grid gap-2 sm:grid-cols-3">
      {(["checkin","stamp","bonus"] as const).map(type => <article key={type} className="rounded-xl border border-ink bg-night-3 p-3">
        <h3 className="text-xl">{t(`type_${type}`)}</h3>
        <p>{t(`desc_${type}`)}</p>
      </article>)}
    </div>
    <p className="mt-3">{t("hiddenHint")}</p>
    {knownGuest && <Link href="/weiter/messepass" prefetch={false}
      className="mt-3 inline-flex min-h-12 items-center rounded-lg border-2 border-ink bg-btn px-4 font-black text-on-btn">
      {t("account")}
    </Link>}
  </section>;
}
