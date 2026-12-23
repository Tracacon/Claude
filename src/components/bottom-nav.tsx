"use client";

import { Link, usePathname } from "@/i18n/navigation";
import { CalendarIcon, HomeIcon, MarketIcon, ScanIcon } from "./icons";
import { mainSwipeHrefs } from "@/lib/swipe";
import { MainSwipe } from "./swipe/main-swipe";
import { UserMenu, type UserMenuData } from "./user-menu";

type Labels = { nav: string; home: string; events: string; scan: string; market: string; profile: string; login: string };

/** Five consistent places. Guests can find the scanner without losing access to search. */
export function BottomNav({ loggedIn, onboarded, menu, labels, scanHref }: {
  loggedIn: boolean;
  onboarded: boolean;
  menu: UserMenuData | null;
  labels: Labels;
  scanHref: string;
}) {
  const pathname = usePathname();
  const is = (href: string) => href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
  const item = (
    href: string, Icon: typeof HomeIcon, label: string, active: boolean,
  ) => (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-0.5 py-2.5 font-semibold ${active ? "text-cream" : "text-cream/75"}`}
    >
      <Icon className="size-6" filled={active} />
      <span className="w-full truncate text-center text-[11px] leading-4">{label}</span>
    </Link>
  );

  const profileHref = onboarded ? "/profil" : loggedIn ? "/willkommen" : "/anmelden";
  const swipeHrefs = mainSwipeHrefs(scanHref, profileHref);
  return (
    <>
      <MainSwipe hrefs={swipeHrefs} />
      <nav aria-label={labels.nav} className="theme-dark fixed inset-x-0 bottom-0 z-20 flex border-t-[3px] border-brand bg-bar/95 px-[env(safe-area-inset-left)] pb-[max(env(safe-area-inset-bottom),0.25rem)] backdrop-blur md:hidden">
        {item("/", HomeIcon, labels.home, is("/"))}
        {item("/termine", CalendarIcon, labels.events, is("/termine"))}
        {item(scanHref, ScanIcon, labels.scan, is("/scannen"))}
        {item("/marktplatz", MarketIcon, labels.market, is("/marktplatz"))}
        {menu ? (
          <UserMenu data={menu} variant="bottom" bottomLabel={labels.profile} />
        ) : (
          <Link
            href={loggedIn ? "/willkommen" : "/anmelden"}
            aria-label={loggedIn ? labels.profile : labels.login}
            className="flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-0.5 py-2.5 font-semibold text-cream/75"
          >
            <span aria-hidden className="size-6 rounded-full border-2 border-current" />
            <span className="text-[11px] leading-4">{labels.profile}</span>
          </Link>
        )}
      </nav>
    </>
  );
}
