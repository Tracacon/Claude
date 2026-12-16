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
  const [t, errors] = await Promise.all([getTranslations("TeamRoles"), getTranslations("Errors")]);
  const supabase = await createClient();
  const [reqs, holders] = await Promise.all([supabase.rpc("team_role_requests"), supabase.rpc("team_badge_holders")]);
  if (reqs.error) console.error("team_role_requests", reqs.error.message);
  if (holders.error) console.error("team_badge_holders", holders.error.message);
  const pending = Array.isArray(reqs.data) ? (reqs.data as Req[]) : [];
  const list = Array.isArray(holders.data) ? (holders.data as Holder[]) : [];
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-cream/70">{t("intro")}</p>
      </header>

      <section className="space-y-3" aria-labelledby="open-role-requests">
        <h2 id="open-role-requests" className="text-lg font-bold">{t("open")}{!reqs.error && ` (${pending.length})`}</h2>
        {reqs.error ? <p role="alert" className="card error">{errors("generic")}</p> : pending.length === 0 ? <p className="card text-sm text-cream/70">{t("none")}</p> : (
          <ul className="grid gap-3 md:grid-cols-2">
            {pending.map((r) => (
              <li key={r.user_id} className="card space-y-2">
                <p className="[overflow-wrap:anywhere]"><Link href={`/u/${r.nickname}`} className="link font-semibold">@{r.nickname}</Link> {t("wants", { role: t(r.role) })}</p>
                {r.role === "dealer" && <p className="text-sm text-cream/70">{t("dealerNote")} <Link href="/team/haendler" className="link">{t("toDealers")}</Link></p>}
                <div className="grid gap-2 min-[400px]:grid-cols-2">
                  {(["1", "0"] as const).map((a) => (
                    <form key={a} action={decideRole} className="min-w-0">
                      <input type="hidden" name="user" value={r.user_id} />
                      <input type="hidden" name="approve" value={a} />
                      <button className={a === "1" ? "btn-primary min-h-11 w-full" : "btn-ghost min-h-11 w-full"}>{a === "1" ? (r.role === "dealer" ? t("done2") : t("approve")) : t("reject")}</button>
                    </form>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3" aria-labelledby="badge-tools">
        <h2 id="badge-tools" className="text-lg font-bold">{t("giveTitle")}</h2>
        <BadgeForm />
        {holders.error ? <p role="alert" className="card error">{errors("generic")}</p> : list.length > 0 && (
          <ul className="grid gap-2 text-sm sm:grid-cols-2">
            {list.map((h) => <li className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-cream/15 p-2" key={`${h.badge}-${h.user_id}`}>
              <Link className="link flex-1 [overflow-wrap:anywhere]" href={`/u/${h.nickname}`}>@{h.nickname}</Link>
              <span className="rounded-full bg-tint/10 px-2 py-0.5 font-semibold">{t(h.badge)}</span>
            </li>)}
          </ul>
        )}
      </section>
    </div>
  );
}
