import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { LanguageSwitch } from "./language-switch";
import { ThemeToggle } from "./theme-toggle";

export async function SiteFooter() {
  const t = await getTranslations("Nav");
  return (
    <footer className="theme-dark relative isolate border-t-[3px] border-brand bg-bar pb-20 text-sm text-cream/75 md:pb-0">
      <div className="mx-auto flex max-w-5xl flex-wrap gap-x-5 gap-y-2 px-4 py-5">
        <span>© {new Date().getFullYear()} Tracacon</span>
        <Link href="/haendler?weitere=1" prefetch={false} className="hover:text-cream">
          {t("dealers")}
        </Link>
        <Link href="/impressum" prefetch={false} className="hover:text-cream">
          {t("imprint")}
        </Link>
        <Link href="/datenschutz" prefetch={false} className="hover:text-cream">
          {t("privacy")}
        </Link>
        <Link href="/regeln" prefetch={false} className="hover:text-cream">
          {t("rules")}
        </Link>
        {/* Auf dem Handy nur hier (oben ist dafür kein Platz) */}
        <span className="flex w-full items-center gap-2 md:hidden">
          <ThemeToggle labels={{ toLight: t("themeLight"), toDark: t("themeDark") }} />
          <LanguageSwitch label={t("language")} />
        </span>
      </div>
    </footer>
  );
}
