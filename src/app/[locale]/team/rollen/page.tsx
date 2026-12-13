import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { requireRole } from "@/lib/auth";
import { decideRole } from "@/lib/actions/roles";
import { createClient } from "@/lib/supabase/server";
import { BadgeForm } from "./badge-form";

type Req = { user_id: string; nickname: string; role: "dealer" | "sponsor" | "creator" | "visitor"; created_at: string };
type Holder = { user_id: string; nickname: string; badge: "sponsor" | "creator" };

export async function generateMetadata({ params }: PageProps<"/[locale]/team/rollen">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "TeamRoles" });
  return { title: t("title"), robots: { index: false } };
}

/** Team: Rollen-Wünsche bestätigen, Abzeichen Sponsor und Creator frei vergeben */
export default async function TeamRolesPage({ params }: PageProps<"/[locale]/team/rollen">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole("team", "admin");
  const t = await getTranslations("TeamRoles");
  const supabase = await createClient();
  const [reqs, holders] = await Promise.all([supabase.rpc("team_role_requests"), supabase.rpc("team_badge_holders")]);
  if (reqs.error) console.error("team_role_requests", reqs.error.message);
  const pending = Array.isArray(reqs.data) ? (reqs.data as Req[]) : [];
  const list = Array.isArray(holders.data) ? (holders.data as Holder[]) : [];
  return (
    <main className="mx-auto w-full max-w-xl space-y-6 px-4 py-6">
      <h1 className="font-display text-2xl font-bold">{t("title")}</h1>
      <p className="text-sm text-cream/70">{t("intro")}</p>

      <section className="space-y-2">
        <h2 className="font-semibold">{t("open")}</h2>
        {pending.length === 0 && <p className="card text-sm text-cream/70">{t("none")}</p>}
        <ul className="space-y-2">
          {pending.map((r) => (
            <li key={r.user_id} className="card space-y-2">
              <p><Link href={`/u/${r.nickname}`} className="link font-semibold">@{r.nickname}</Link> {t("wants", { role: t(r.role) })}</p>
              {r.role === "dealer" && <p className="text-sm text-cream/70">{t("dealerNote")} <Link href="/team/haendler" className="link">{t("toDealers")}</Link></p>}
              <div className="flex gap-2">
                {(["1", "0"] as const).map((a) => (
                  <form key={a} action={decideRole} className="flex-1">
                    <input type="hidden" name="user" value={r.user_id} />
                    <input type="hidden" name="approve" value={a} />
                    <button className={a === "1" ? "btn-primary w-full" : "btn-ghost w-full"}>{a === "1" ? (r.role === "dealer" ? t("done2") : t("approve")) : t("reject")}</button>
                  </form>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">{t("giveTitle")}</h2>
        <BadgeForm />
        <ul className="text-sm">
          {list.map((h) => <li key={`${h.badge}-${h.user_id}`}>@{h.nickname}: {t(h.badge)}</li>)}
        </ul>
      </section>
    </main>
  );
}
