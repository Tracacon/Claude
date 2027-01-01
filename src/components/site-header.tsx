import { Suspense } from "react";
import { MyWaitlistLink } from "./entry/my-waitlist-link";
import { InlineIcon } from "@/components/area-icons";
import { Link } from "@/i18n/navigation";
import { canUseScanner } from "@/lib/auth";
import { getHeaderData } from "@/lib/user-menu-data";
import { BackButton } from "./back-button";
import { DesktopNav, HeaderHome } from "./desktop-nav";
import { BottomNav } from "./bottom-nav";
import { NavGestures } from "./nav-gestures";
import { NavTracker } from "./nav-tracker";
import { CreateMenu } from "./create-menu";
import { HeartIcon, MessageIcon, SearchIcon } from "./icons";
import { LanguageSwitch } from "./language-switch";
import { ThemeToggle } from "./theme-toggle";
import { PresencePing } from "./presence-ping";
import { UserMenu } from "./user-menu";

const LOGO_URL = "/tracacon-wortmarke.webp"; // Wortmarke der offiziellen TRACACON-Homepage, lokal ausgeliefert

export async function SiteHeader() {
  const { t, profile, onboarded, isTeam, reports, unread, activity, menu } = await getHeaderData();
  const createLabels = {
    create: t("create"),
    post: t("createPost"),
    postHint: t("createPostHint"),
    listing: t("createListing"),
    listingHint: t("createListingHint"),
    collection: t("createCollection"),
    collectionHint: t("createCollectionHint"),
    close: t("close"),
  };
  // Der Scanner bleibt am selben Platz; wenn nötig erklärt der Einstieg den Login.
  const scanner = onboarded && canUseScanner(profile);
  // Bewusstes Tippen öffnet sofort die Kamera; nur beim Wischen kommt erst die Startseite (src/lib/swipe.ts).
  const scanHref = scanner ? "/scannen?modus=preis" : "/scannen/einstieg";
  const scanLabels = scanner
    ? { scan: t("createScan"), scanHint: t("createScanHint"), page: t("createScanPage"), pageHint: t("createScanPageHint") }
    : null;

  // Gäste teilen sich in der Halle eine Internetadresse: nur die Hauptbereiche vorladen (siehe wrangler.jsonc)
  const guestPrefetch = profile ? undefined : false;

  return (
    <>
      <NavTracker viewer={`${profile?.id ?? ""}:${profile?.role ?? ""}`} />
      <NavGestures refreshLabel={t("refreshing")} backLabel={t("back")} />
      <header className="theme-dark sticky top-0 z-20 border-b-[3px] border-brand bg-bar/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-1.5 px-4 py-2.5 sm:gap-2.5 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">
          <BackButton label={t("back")} />
          {/* Logo gibt auf schmalen Handys nach, damit alle Symbole rechts daneben Platz haben */}
          <HeaderHome>
            {/* Lokale Kopie der offiziellen Wortmarke: kein zusätzlicher Abruf der Homepage */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={LOGO_URL} alt="Tracacon" width={112} height={32} className="h-8 w-auto max-w-full object-contain object-left" />
          </HeaderHome>
          <nav className="ml-auto flex shrink-0 items-center gap-0.5 text-sm sm:gap-1">
            <DesktopNav labels={{ events: t("events"), scan: t("scanTab"), market: t("market") }} scanHref={scanHref} />
            <Link href="/suche" prefetch={guestPrefetch} aria-label={t("search")} className="hidden min-h-11 items-center rounded-lg px-1.5 py-1.5 font-display text-base font-bold uppercase tracking-wider text-cream/85 hover:text-brand-ink md:inline-flex">
              <SearchIcon className="size-5 xl:hidden" /><span className="hidden xl:inline">{t("search")}</span>
            </Link>
            {onboarded && (
              <Link href="/nachrichten" aria-label={unread > 0 ? t("messagesCount", { count: unread }) : t("messages")} className="relative hidden items-center rounded-lg px-2 py-1.5 font-display text-base font-bold uppercase tracking-wider text-cream/85 hover:text-brand-ink md:inline-flex">
                <MessageIcon className="size-5 xl:hidden" /><span className="hidden xl:inline">{t("messages")}</span>
                {unread > 0 && (
                  <span className="ml-1 rounded-full bg-brand px-1.5 py-0.5 text-xs font-bold text-on-brand">{unread}</span>
                )}
              </Link>
            )}
            {onboarded && <CreateMenu labels={createLabels} scan={scanLabels} />}
            <Link href="/suche" prefetch={guestPrefetch} aria-label={t("search")} className="rounded-lg p-1.5 text-cream hover:text-brand-ink md:hidden">
              <SearchIcon className="size-[26px]" />
            </Link>
            {onboarded && (
              <Link
                href="/aktivitaet"
                aria-label={activity > 0 ? t("activityCount", { count: activity }) : t("activity")}
                className="relative rounded-lg p-1.5 text-cream hover:text-brand-ink"
              >
                <HeartIcon className="size-[26px]" />
                {activity > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-danger px-1 text-center text-xs font-bold leading-5 text-white">
                    {activity > 99 ? "99+" : activity}
                  </span>
                )}
              </Link>
            )}
            {onboarded && (
              <Link
                href="/nachrichten"
                aria-label={unread > 0 ? t("messagesCount", { count: unread }) : t("messages")}
                className="relative rounded-lg p-1.5 text-cream hover:text-brand-ink md:hidden"
              >
                <MessageIcon className="size-[26px]" />
                {unread > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-danger px-1 text-center text-xs font-bold leading-5 text-white">
                    {unread > 99 ? "99+" : unread}
                  </span>
                )}
              </Link>
            )}
            {isTeam && (
              <Link href="/moderation" className="relative rounded-lg px-2 py-1.5 hover:bg-tint/5" aria-label={t("moderation")}>
                <span className="hidden md:inline">{t("moderation")}</span>
                <span className="text-xl md:hidden" aria-hidden><InlineIcon name="flag" /></span>
                {reports > 0 && (
                  <span className="ml-1 rounded-full bg-danger px-1.5 py-0.5 text-xs font-bold text-white">{reports}</span>
                )}
              </Link>
            )}
            {menu ? (
              <UserMenu data={menu} variant="header" />
            ) : profile ? (
              <Link href="/willkommen" className="rounded-lg px-2 py-1.5 hover:bg-tint/5">
                {t("profile")}
              </Link>
            ) : (
              <>
                {/* Ohne Konto gibt es kein Profilmenü; am Handy steht der Einstieg auf der Startseite */}
                <Link href="/haendler?weitere=1" prefetch={false} className="hidden rounded-lg px-2 py-1.5 font-display text-base font-bold uppercase tracking-wider text-cream/85 hover:text-brand-ink md:inline">
                  {t("dealers")}
                </Link>
                <Link href="/registrieren" prefetch={false} className="hidden rounded-lg px-2 py-1.5 font-display text-base font-bold uppercase tracking-wider text-cream/85 hover:text-brand-ink md:inline">
                  {t("register")}
                </Link>
                <Link href="/anmelden" prefetch={false} className="btn-primary px-3 py-1.5">
                  {t("login")}
                </Link>
              </>
            )}
            {/* Hell/Dunkel und Sprache: auf dem Handy unten in der Fußzeile, damit die Kopfzeile ruhig bleibt */}
            <span className="hidden items-center gap-1 md:flex">
              <ThemeToggle labels={{ toLight: t("themeLight"), toDark: t("themeDark") }} />
              <LanguageSwitch label={t("language")} />
            </span>
          </nav>
        </div>
        <Suspense fallback={null}><MyWaitlistLink /></Suspense>
      </header>
      {onboarded && <PresencePing />}
      <BottomNav
        loggedIn={Boolean(profile)}
        onboarded={onboarded}
        menu={menu}
        scanHref={scanHref}
        labels={{
          nav: t("mainNav"),
          home: t("homeTab"),
          events: t("events"),
          scan: t("scanTab"),
          market: t("market"),
          profile: t("profileTab"),
          login: t("login"),
        }}
      />
    </>
  );
}
