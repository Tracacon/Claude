import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { requireProfile } from "@/lib/auth";
import { cleanFeedbackPage, type FeedbackKind, type FeedbackStatus } from "@/lib/feedback";
import { createClient } from "@/lib/supabase/server";
import { FeedbackForm } from "./feedback-form";

type MyFeedback = { id: string; kind: FeedbackKind; body: string; status: FeedbackStatus; created_at: string };

export async function generateMetadata({ params }: PageProps<"/[locale]/kummerkasten">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Feedback" });
  return { title: t("title") };
}

/** Kummerkasten: Ideen, Fehler und Wünsche ans Team schicken; darunter die eigenen Einsendungen mit Stand. */
export default async function FeedbackPage({ params, searchParams }: PageProps<"/[locale]/kummerkasten">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireProfile();
  const sp = await searchParams;
  const from = cleanFeedbackPage(typeof sp.von === "string" ? sp.von : null);

  const supabase = await createClient();
  const { data } = await supabase.rpc("my_feedback", { p_limit: 20 });
  const mine = (data ?? []) as MyFeedback[];

  const t = await getTranslations("Feedback");
  const format = await getFormatter();

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-cream/70">{t("intro")}</p>
      </div>
      <FeedbackForm page={from} />
      {mine.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">{t("mineTitle")}</h2>
          <ul className="space-y-2">
            {mine.map((f) => (
              <li key={f.id} className="card space-y-1 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-tint/10 px-2.5 py-1">{t(`kind.${f.kind}`)}</span>
                  <span className={`rounded-full px-2.5 py-1 font-semibold ${f.status === "done" ? "bg-ok/15 text-ok" : "bg-brand/15 text-brand-ink"}`}>
                    {t(`mineStatus.${f.status}`)}
                  </span>
                  <span className="text-cream/50">{format.dateTime(new Date(f.created_at), { dateStyle: "short" })}</span>
                </div>
                <p className="line-clamp-3 whitespace-pre-line text-cream/80">{f.body}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
