import { InlineIcon } from "@/components/area-icons";
import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Avatar } from "@/components/avatar";
import { MessageButton } from "@/components/message-button";
import { Link } from "@/i18n/navigation";
import { requireRole } from "@/lib/auth";
import type { FeedbackKind, FeedbackStatus } from "@/lib/feedback";
import { createClient } from "@/lib/supabase/server";
import { FeedbackActions } from "./feedback-actions";

type TeamFeedback = {
  id: string;
  kind: FeedbackKind;
  body: string;
  page: string | null;
  device: string | null;
  status: FeedbackStatus;
  note: string | null;
  created_at: string;
  updated_at: string;
  author_id: string | null;
  author_nickname: string | null;
  author_avatar_id: string | null;
  handled_by_nickname: string | null;
  total_count: number;
};

const ICONS = { idea: <InlineIcon name="idea" />, bug: <InlineIcon name="bug" />, other: <InlineIcon name="message" /> } as const;

export async function generateMetadata({ params }: PageProps<"/[locale]/team/kummerkasten">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Feedback" });
  return { title: t("teamTitle") };
}

/** Fürs Team: alle Einsendungen aus dem Kummerkasten mit Namen, Stand und Knopf zum Nachfragen im Chat. */
export default async function TeamFeedbackPage({ params, searchParams }: PageProps<"/[locale]/team/kummerkasten">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await requireRole("team", "admin");
  const sp = await searchParams;
  const done = sp.ansicht === "erledigt";

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_feedback", { p_done: done, p_limit: 100, p_offset: 0 });
  const items = (data ?? []) as TeamFeedback[];

  const t = await getTranslations("Feedback");
  const format = await getFormatter();
  const total = items[0] ? Number(items[0].total_count) : 0;
  const newCount = items.filter((f) => f.status === "new").length;

  const tab = (href: string, label: string, active: boolean) => (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex-1 rounded-full px-3 py-2 text-center text-sm font-semibold ${active ? "bg-brand text-on-brand" : "bg-tint/5 text-cream/70 hover:bg-tint/10"}`}
    >
      {label}
    </Link>
  );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">{t("teamTitle")}</h1>
        <p className="text-sm text-cream/70">{t("teamIntro")}</p>
        {!done && newCount > 0 && <p className="mt-1 text-sm font-semibold text-brand-ink">{t("newCount", { count: newCount })}</p>}
      </div>
      <nav className="flex gap-2" aria-label={t("teamTitle")}>
        {tab("/team/kummerkasten", t("tabOpen"), !done)}
        {tab("/team/kummerkasten?ansicht=erledigt", t("tabDone"), done)}
      </nav>
      {error && <p className="error">{error.message}</p>}
      {items.length === 0 ? (
        <p className="card text-cream/70">{done ? t("emptyDone") : t("emptyOpen")}</p>
      ) : (
        <ul className="space-y-3">
          {items.map((f) => (
            <li key={f.id} className={`card space-y-3 ${f.status === "new" ? "border-brand/60" : ""}`}>
              <div className="flex items-center gap-3">
                {f.author_id && f.author_nickname ? (
                  <Link href={`/u/${f.author_nickname}`} className="flex min-w-0 items-center gap-2 hover:underline">
                    <Avatar userId={f.author_id} avatarId={f.author_avatar_id} nickname={f.author_nickname} size="sm" />
                    <span className="truncate font-semibold">@{f.author_nickname}</span>
                  </Link>
                ) : (
                  <span className="text-sm text-cream/60">{t("authorGone")}</span>
                )}
                <span className="ml-auto shrink-0 text-xs text-cream/50">
                  {format.dateTime(new Date(f.created_at), { dateStyle: "short", timeStyle: "short" })}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-tint/10 px-2.5 py-1 font-semibold">
                  <span aria-hidden>{ICONS[f.kind]} </span>
                  {t(`kind.${f.kind}`)}
                </span>
                <span className={`rounded-full px-2.5 py-1 font-semibold ${f.status === "new" ? "bg-brand/15 text-brand-ink" : f.status === "done" ? "bg-ok/15 text-ok" : "bg-tint/10 text-cream/70"}`}>
                  {t(`status.${f.status}`)}
                </span>
              </div>
              <p className="whitespace-pre-line">{f.body}</p>
              {(f.page || f.device) && (
                <p className="text-xs text-cream/60">
                  {f.page && (
                    <>
                      {t("fromPage")}{" "}
                      <Link href={f.page} className="link">{f.page}</Link>
                    </>
                  )}
                  {f.page && f.device && " · "}
                  {f.device}
                </p>
              )}
              {f.note && (
                <div className="rounded-xl bg-night-3 p-3 text-sm">
                  <span className="text-cream/60">{t("noteShown", { nickname: f.handled_by_nickname ?? "?" })}: </span>
                  <span className="whitespace-pre-line">{f.note}</span>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {f.author_id && f.author_nickname && f.author_id !== me.id && <MessageButton userId={f.author_id} />}
              </div>
              <FeedbackActions id={f.id} status={f.status} />
            </li>
          ))}
        </ul>
      )}
      {total > items.length && <p className="text-center text-xs text-cream/50">{t("more", { count: total - items.length })}</p>}
    </div>
  );
}
