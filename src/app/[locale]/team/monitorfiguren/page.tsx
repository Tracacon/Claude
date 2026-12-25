/* eslint-disable @next/next/no-img-element -- geschützte Figurenbilder aus der eigenen App */
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { requireRole } from "@/lib/auth";
import { reviewMonitorFigure } from "@/lib/actions/monitor-figures";
import { createClient } from "@/lib/supabase/server";

type Figure = { id: string; name: string; status: "pending" | "approved" | "rejected"; event: string };

export async function generateMetadata({ params }: PageProps<"/[locale]/team/monitorfiguren">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "MonitorFigures" });
  return { title: t("title"), robots: { index: false } };
}

/** Team: Figuren der Gäste prüfen, bevor sie auf den Messe-Monitoren erscheinen */
export default async function MonitorFiguresPage({ params }: PageProps<"/[locale]/team/monitorfiguren">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole("team", "admin");
  const t = await getTranslations("MonitorFigures");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("monitor_figures_team");
  if (error) console.error("monitor_figures_team", error.message);
  const figures = (data ?? []) as Figure[];
  const button = (f: Figure, approve: boolean, label: string) => (
    <form action={reviewMonitorFigure}>
      <input type="hidden" name="id" value={f.id} />
      <input type="hidden" name="approve" value={approve ? "1" : "0"} />
      <button className={approve ? "btn-primary min-h-11" : "btn-ghost min-h-11"} aria-label={`${label}: ${f.name}`}>{label}</button>
    </form>
  );

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Link className="link inline-flex min-h-11 items-center gap-2 text-sm" href="/team"><span aria-hidden>←</span>{t("back")}</Link>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="max-w-2xl text-sm text-cream/80">{t("intro")}</p>
      </div>
      {error ? <p role="alert" className="card text-sm">{t("missing")}</p>
        : figures.length === 0 ? <p className="card text-sm text-cream/80">{t("empty")}</p> : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {figures.map((f) => (
              <li key={f.id} className="card flex flex-col gap-3">
                <div className="h-52 rounded-lg bg-[#1f3a3b] p-3">
                  <img src={`/api/einlass/${f.id}/figuren/${f.id}?team=1`} alt={t("figureOf", { name: f.name })} className="size-full object-contain" />
                </div>
                <div className="flex-1">
                  <h2 className="break-words font-semibold">{f.name}</h2>
                  <p className="text-sm text-cream/80">{f.event}</p>
                  <p className="text-sm font-semibold">{t(`status_${f.status}`)}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {f.status !== "approved" && button(f, true, t("approve"))}
                  {f.status !== "rejected" && button(f, false, t(f.status === "approved" ? "remove" : "reject"))}
                </div>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}
