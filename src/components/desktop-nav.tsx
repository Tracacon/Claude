"use client";

import type { ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Link, usePathname } from "@/i18n/navigation";
import { mainSection } from "@/lib/nav-history";
import { CalendarIcon, MarketIcon, ScanIcon } from "./icons";

/** Dieselbe Hauptreihenfolge wie unten am Handy; das Logo ist Start, der Avatar öffnet das Profil. */
export function DesktopNav({ labels, scanHref }: { labels: { events: string; scan: string; market: string }; scanHref: string }) {
  const path = usePathname();
  const search = useSearchParams().toString();
  const active = mainSection(path + (search ? "?" + search : ""));
  const items = [
    { href: "/termine", section: "events", Icon: CalendarIcon, label: labels.events },
    { href: scanHref, section: "scan", Icon: ScanIcon, label: labels.scan },
    { href: "/marktplatz", section: "market", Icon: MarketIcon, label: labels.market },
  ] as const;
  return <div className="hidden items-center gap-0.5 md:flex">
    {items.map(({ href, section, Icon, label }) => <Link key={section} href={href} aria-label={label} aria-current={active === section ? "page" : undefined}
      className={`inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-bold ${active === section ? "bg-brand/15 text-brand-ink" : "text-cream/85 hover:text-brand-ink"}`}>
      <Icon className="size-6 xl:hidden" filled={active === section}/>
      <span className="sr-only xl:not-sr-only">{label}</span>
    </Link>)}
  </div>;
}

export function HeaderHome({ children }: { children: ReactNode }) {
  const active = usePathname() === "/";
  return <Link href="/" className="min-w-0 shrink" aria-label="Tracacon" aria-current={active ? "page" : undefined}>{children}</Link>;
}
