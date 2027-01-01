import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { guestMessages } from "@/i18n/client-messages";
import { routing } from "@/i18n/routing";
import { SiteFooter } from "@/components/site-footer";
import { InstallBanner } from "@/components/install-banner";
import { SiteHeader } from "@/components/site-header";
import "@fontsource-variable/nunito";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource/barlow-condensed/latin-800.css";
import { parseTheme, THEME_COLOR, THEME_COOKIE } from "@/lib/theme";
import { ViewBanner } from "@/components/view-banner";
import { EntryAlerts } from "@/components/entry/entry-alert";
import "../globals.css";
import "../entry-projection.css";


export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Meta" });
  return {
    title: { default: t("title"), template: `%s · ${t("title")}` },
    description: t("description"),
    robots: { index: false, follow: false }, // bis zum offiziellen Start
    applicationName: "Tracacon App",
    appleWebApp: { capable: true, title: "Tracacon", statusBarStyle: "black" },
    icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
  };
}

export async function generateViewport(): Promise<Viewport> {
  // Statusleiste am Handy passend zum Tag- oder Nachtmodus; ohne eigene Wahl nach der Geräte-Einstellung
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return {
    themeColor: theme
      ? THEME_COLOR[theme]
      : [
          { media: "(prefers-color-scheme: light)", color: THEME_COLOR.light },
          { media: "(prefers-color-scheme: dark)", color: THEME_COLOR.dark },
        ],
    width: "device-width",
    initialScale: 1,
    // Ohne "cover" meldet das iPhone den Bereich am Home-Balken nicht, und die untere Leiste rutscht darauf
    viewportFit: "cover",
  };
}

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <html lang={locale} data-theme={theme} className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <NextIntlClientProvider timeZone="Europe/Berlin" messages={guestMessages(await getMessages())}>
          <div id="app-scroll" className="app-scroll flex min-h-full flex-1 flex-col">
          <SiteHeader />
          <Suspense fallback={null}><EntryAlerts /></Suspense>
          <ViewBanner />
          <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-[calc(env(safe-area-inset-bottom)+6rem)] pt-6 md:pb-10 sm:pt-10">{children}</main>
          <SiteFooter />
          </div>
          <InstallBanner />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
