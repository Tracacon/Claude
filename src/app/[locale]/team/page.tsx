import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { requireRole } from "@/lib/auth";
import { hasServiceKey } from "@/lib/service";
import { getUserMenu } from "@/lib/user-menu-data";

export async function generateMetadata({ params }: PageProps<"/[locale]/team">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Nav" });
  return { title: t("teamTitle"), robots: { index: false } };
}

/** Team: Übersicht aller Team-Seiten (im Profilmenü steht dafür nur noch der eine Eintrag „Team“) */
export default async function TeamPage({ params }: PageProps<"/[locale]/team">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole("team", "admin");
  const t = await getTranslations("Nav");
  const entry = await getTranslations("Entry");
  const { reports, feedback } = await getUserMenu();

  const entries: { href: string; icon: string; label: string; count?: number }[] = [
    { href: "/moderation", icon: "⚑", label: t("moderation"), count: reports },
    { href: "/team/kummerkasten", icon: "🗂", label: t("teamFeedback"), count: feedback },
    { href: "/team/zahlen", icon: "📊", label: t("teamStats") },
    { href: "/team/termine", icon: "📅", label: t("teamEvents") },
    { href: "/team/einlass", icon: "🚪", label: entry("title") },
    { href: "/team/haendler", icon: "🏪", label: t("teamDealers") },
    { href: "/team/rollen", icon: "🏷", label: t("teamRoles") },
    { href: "/team/stationen", icon: "📍", label: t("teamStations") },
    ...(hasServiceKey() ? [{ href: "/team/messepass", icon: "🎟", label: t("teamPassLive") }] : []),
    { href: "/team/messepass-test", icon: "🎟", label: t("teamPassTest") },
    { href: "/team/scan-test", icon: "📷", label: t("teamScanTest") },
  ];

  return (
    <main className="mx-auto w-full max-w-xl px-4 py-6">
      <h1 className="font-display text-2xl font-bold">{t("teamTitle")}</h1>
      <p className="mt-1 text-sm text-cream/70">{t("teamIntro")}</p>
      <ul className="mt-5 grid gap-2">
        {entries.map((e) => (
          <li key={e.href}>
            <Link href={e.href} className="flex items-center gap-3 rounded-2xl border-[3px] border-ink bg-night-2 px-4 py-3 font-semibold hover:bg-tint/5">
              <span aria-hidden className="w-6 text-center text-lg">{e.icon}</span>
              <span className="flex-1">{e.label}</span>
              {e.count ? <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-bold text-on-brand">{e.count}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
