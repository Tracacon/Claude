"use client";

import { Link, usePathname } from "@/i18n/navigation";
import { CreateMenu } from "./create-menu";
import { HomeIcon, MarketIcon, ScanIcon, SearchIcon } from "./icons";
import { MainSwipe } from "./swipe/main-swipe";
import { UserMenu, type UserMenuData } from "./user-menu";

type Labels = { home: string; market: string; search: string; priceCheck: string; profile: string; login: string };
type CreateLabels = Parameters<typeof CreateMenu>[0]["labels"];

/**
 * Leiste am unteren Rand wie bei Instagram, nur Symbole:
 * Feed · Preis-Check (Scanner) · Erstellen (+) · Marktplatz · Profil.
 * Suchen (Lupe), Aktivität (Herz) und Nachrichten stehen oben rechts.
 * Ohne Scanner (nicht angemeldet, Notschalter) steht an zweiter Stelle wie früher Suchen.
 * Zwischen Feed, Marktplatz, Nachrichten und Profil kann man nach links und rechts wischen.
 */
export function BottomNav({
  loggedIn,
  onboarded,
  menu,
  labels,
  createLabels,
  scanLabels,
  scanner,
}: {
  loggedIn: boolean;
  onboarded: boolean;
  menu: UserMenuData | null;
  labels: Labels;
  createLabels: CreateLabels;
  scanLabels: Parameters<typeof CreateMenu>[0]["scan"];
  /** Darf scannen: Preis-Check unten statt Suchen */
  scanner: boolean;
}) {
  const pathname = usePathname();
  const is = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

  const item = (href: string, Icon: typeof HomeIcon, label: string, active: boolean, badge = 0) => (
    <Link
      href={href}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className={`relative flex flex-1 items-center justify-center py-3 ${active ? "text-cream" : "text-cream/75"}`}
    >
      <Icon className="size-[26px]" filled={active} />
      {badge > 0 && (
        <span className="absolute left-1/2 top-1.5 ml-1.5 min-w-4 rounded-full bg-danger px-1 text-center text-[10px] font-bold leading-4 text-white">
          {badge}
        </span>
      )}
    </Link>
  );

  // Wischen nur zwischen Bereichen, die man ohne Umweg öffnen kann
  const swipeHrefs = onboarded ? ["/", "/marktplatz", "/nachrichten", "/profil"] : ["/", "/marktplatz"];

  return (
    <>
    <MainSwipe hrefs={swipeHrefs} />
    <nav
      aria-label="Navigation"
      className="theme-dark fixed inset-x-0 bottom-0 z-20 flex border-t-[3px] border-brand bg-bar/95 px-[env(safe-area-inset-left)] pb-[max(env(safe-area-inset-bottom),0.25rem)] backdrop-blur sm:hidden"
    >
      {item("/", HomeIcon, labels.home, is("/"))}
      {scanner
        ? item("/scannen?modus=preis", ScanIcon, labels.priceCheck, is("/scannen"))
        : item("/suche", SearchIcon, labels.search, is("/suche"))}
      {onboarded && (
        <div className="flex flex-1 items-center justify-center">
          <CreateMenu labels={createLabels} scan={scanLabels} buttonClassName="flex w-full items-center justify-center py-3 text-cream/75 hover:text-cream" />
        </div>
      )}
      {item("/marktplatz", MarketIcon, labels.market, is("/marktplatz"))}
      {menu ? (
        <UserMenu data={menu} variant="bottom" />
      ) : (
        <Link
          href={loggedIn ? "/willkommen" : "/anmelden"}
          aria-label={loggedIn ? labels.profile : labels.login}
          className="flex flex-1 items-center justify-center py-3 text-cream/75"
        >
          <span aria-hidden className="size-[26px] rounded-full border-2 border-current" />
        </Link>
      )}
    </nav>
    </>
  );
}
