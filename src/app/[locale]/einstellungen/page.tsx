import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Avatar } from "@/components/avatar";
import { Link } from "@/i18n/navigation";
import { getSessionUser, requireProfile } from "@/lib/auth";

export async function generateMetadata({ params }: PageProps<"/[locale]/einstellungen">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Settings" });
  return { title: t("title") };
}

/** Einstellungen: Übersicht mit drei kurzen Bereichen statt einer langen Seite. */
export default async function SettingsPage({ params }: PageProps<"/[locale]/einstellungen">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const profile = await requireProfile();
  const user = await getSessionUser();
  const t = await getTranslations("Settings");

  const sections = [
    { href: "/einstellungen/profil", icon: "👤", title: t("sectionProfile"), hint: t("sectionProfileHint") },
    { href: "/einstellungen/privatsphaere", icon: "🔒", title: t("sectionPrivacy"), hint: t("sectionPrivacyHint") },
    { href: "/einstellungen/konto", icon: "⚙️", title: t("sectionAccount"), hint: t("sectionAccountHint") },
  ] as const;

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <div className="flex items-center gap-3">
        <Avatar userId={profile.id} avatarId={profile.avatar_id} nickname={profile.nickname!} size="md" />
        <div className="min-w-0">
          <p className="truncate font-semibold">@{profile.nickname}</p>
          <p className="truncate text-sm text-cream/60">{user?.email}</p>
        </div>
      </div>
      <ul className="card divide-y divide-line p-0">
        {sections.map((s) => (
          <li key={s.href}>
            <Link href={s.href} className="flex items-center gap-4 px-4 py-4 hover:bg-tint/5">
              <span aria-hidden className="text-2xl">{s.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{s.title}</span>
                <span className="block text-sm text-cream/60">{s.hint}</span>
              </span>
              <span aria-hidden className="text-xl text-cream/40">›</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
