import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { requireRole } from "@/lib/auth";
import { eventDay } from "@/lib/event-format";
import { getSyncState, isEventSyncConfigured } from "@/lib/events";
import { createClient } from "@/lib/supabase/server";
import { isInstagramConfigured } from "@/lib/instagram";
import { InstagramButton } from "./instagram-button";
import { SyncButton } from "./sync-button";

type Row = {
  id: string;
  name: string;
  starts_at: string;
  ends_at: string;
  city: string | null;
  published: boolean;
  has_code: boolean;
  checkin_count: number;
};

export async function generateMetadata({ params }: PageProps<"/[locale]/team/termine">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Events" });
  return { title: t("teamTitle") };
}

export default async function TeamEventsPage({ params }: PageProps<"/[locale]/team/termine">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const profile = await requireRole("team", "admin");
  const wifi = await getTranslations("EventWifi");
  const t = await getTranslations("Events");
  const [review, errors] = await Promise.all([getTranslations("ShowCheck"), getTranslations("Errors")]);
  const format = await getFormatter();

  const supabase = await createClient();
  const [{ data, error }, sync, ig] = await Promise.all([
    supabase.rpc("team_event_overview"),
    getSyncState(),
    supabase.rpc("instagram_sync_status"),
  ]);
  const insta = (ig.data ?? null) as { synced_at: string | null; error: string | null; imported_count: number } | null;
  const tIg = await getTranslations("Instagram");
  if (error) console.error("team_event_overview", error.message);
  if (ig.error) console.error("instagram_sync_status", ig.error.message);
  const rows = (data ?? []) as Row[];
  const configured = isEventSyncConfigured();
  const instagramConfigured = isInstagramConfigured();

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{t("teamTitle")}</h1>
        <p className="text-sm text-cream/70">{t("teamIntro")}</p>
        <div className="mt-1 flex flex-wrap gap-x-4 text-sm">
          <a href="#odoo-sync" className="link inline-flex min-h-11 items-center">{t("syncTitle")}</a>
          <a href="#instagram-sync" className="link inline-flex min-h-11 items-center">{tIg("title")}</a>
        </div>
      </div>

      <section aria-labelledby="team-events-list">
        <h2 id="team-events-list" className="mb-3 text-lg font-bold">{t("title")}</h2>
        {error ? <p role="alert" className="card error">{errors("generic")}</p> : rows.length === 0 ? (
          <p className="card text-cream/70">{t("empty")}</p>
        ) : (
          <ul className="space-y-2">
            {rows.map((r) => (
              <li key={r.id} className="card grid gap-3 p-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                <div className="min-w-0">
                  <Link href={`/termine/${r.id}`} className="link inline-flex min-h-11 items-center font-semibold [overflow-wrap:anywhere]">{r.name}</Link>
                  <p className="text-sm text-cream/70">
                    {eventDay({ ...r, timezone: null }, locale)}
                    {r.city ? ` · ${r.city}` : ""}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-cream/70">
                    {!r.published && <span className="rounded-full bg-tint/10 px-2 py-0.5 font-semibold">{t("hidden")}</span>}
                    <span>{t("checkinCount", { count: Number(r.checkin_count) })}</span>
                  </p>
                </div>
                <div className="grid gap-2 min-[420px]:flex min-[420px]:flex-wrap">
                  <Link href={`/team/termine/${r.id}/aushang`} className="btn-primary min-h-11 text-center">
                    {r.has_code ? t("poster") : t("posterCreate")}
                  </Link>
                  {profile.role === "admin" && <Link href={`/team/termine/${r.id}/wlan`} className="btn-ghost min-h-11 text-center">{wifi("manage")}</Link>}
                  {r.published && <Link href={`/team/termine/${r.id}/probe`} className="btn-ghost min-h-11 text-center">{review("title")}</Link>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        <section id="odoo-sync" className="card scroll-mt-24 space-y-3">
          <h2 className="text-lg font-bold">{t("syncTitle")}</h2>
          {!configured && <p className="text-sm text-brand-ink">{t("syncNotConfigured")}</p>}
          <p className="text-sm text-cream/70">
            {sync.synced_at
              ? t("syncLast", { when: format.dateTime(new Date(sync.synced_at), { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" }) })
              : t("syncNever")}
          </p>
          {sync.error && <p className="error">{t("syncError", { error: sync.error })}</p>}
          {configured && <SyncButton />}
        </section>

        <section id="instagram-sync" className="card scroll-mt-24 space-y-3">
          <h2 className="text-lg font-bold">{tIg("title")}</h2>
          <p className="text-sm text-cream/70">{tIg("intro")}</p>
          {!instagramConfigured && <p className="text-sm text-brand-ink">{tIg("notConfigured")}</p>}
          {ig.error ? <p role="alert" className="error">{errors("generic")}</p> : <p className="text-sm text-cream/70">
            {insta?.synced_at
              ? t("syncLast", { when: format.dateTime(new Date(insta.synced_at), { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" }) })
              : t("syncNever")}
            {insta ? ` · ${tIg("total", { count: insta.imported_count })}` : ""}
          </p>}
          {insta?.error && <p className="error">{t("syncError", { error: insta.error })}</p>}
          {instagramConfigured && <InstagramButton />}
        </section>

      </div>
    </div>
  );
}
