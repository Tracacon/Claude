import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/auth";
import { createDemoProbe, createProbe } from "@/lib/event-pass/actions";
import { ProbeButton } from "@/components/event-pass/forms";

export default async function PassRehearsal() {
  await requireRole("team", "admin");
  const t = await getTranslations("EventPass");
  return <div className="mx-auto grid max-w-3xl gap-5">
    <header>
      <p className="font-bold uppercase tracking-widest">{t("probeTag")}</p>
      <h1 className="text-5xl">{t("probeTitle")}</h1>
    </header>
    <p>{t("probeIntro")}</p>
    <section className="grid gap-3 rounded-2xl border-2 border-ink bg-night-2 p-4">
      <p>{t("probeDemoIntro")}</p>
      <ProbeButton submitAction={createDemoProbe} label={t("probeDemoStart")}
        error={t("probeUnavailable")} pendingLabel={t("pending")} />
    </section>
    <div className="flex flex-wrap gap-3">
      <ProbeButton submitAction={createProbe.bind(null, "early")} label={t("probeEarly")}
        error={t("probeUnavailable")} pendingLabel={t("pending")} />
      <ProbeButton submitAction={createProbe.bind(null, "late")} label={t("probeLate")}
        error={t("probeUnavailable")} pendingLabel={t("pending")} />
    </div>
  </div>;
}
