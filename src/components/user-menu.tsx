"use client";
/* eslint-disable @next/next/no-img-element -- Profilbild aus Supabase Storage */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import { signOut } from "@/lib/actions/auth";
import { setViewMode } from "@/lib/actions/view-mode";
import { avatarUrl } from "@/lib/social";

export type UserMenuData = {
  id: string;
  nickname: string;
  avatarId: string | null;
  role: "member" | "team" | "admin";
  /** Team/Admin darf die Ansicht wechseln; view = gerade gewählte Ansicht */
  canSwitchView?: boolean;
  view?: "haendler" | "besucher" | null;
  realMessepass?: boolean;
  unread: number;
  requests: number;
  reports: number;
  feedback: number;
  /** Messepass ist öffentlich eingeschaltet (EVENT_PASS_ENABLED): Eintrag „Messepass“ zeigen */
  pass?: boolean;
  labels: Record<
    | "menu" | "myProfile" | "myListings" | "savedSearches" | "messages" | "followers" | "following" | "requests"
    | "badges" | "settings" | "moderation" | "feedback" | "teamFeedback" | "teamStats" | "teamScanTest" | "teamEvents" | "teamPassTest" | "teamStations" | "teamDealers" | "viewAs" | "viewTeam" | "viewDealer" | "viewVisitor" | "pass" | "teamPassLive" | "admin" | "logout" | "profile" | "close",
    string
  >;
};

function Face({ data, size }: { data: UserMenuData; size: string }) {
  return data.avatarId ? (
    <img src={avatarUrl(data.id, data.avatarId)} alt="" className={`${size} rounded-full bg-night-3 object-cover`} />
  ) : (
    <span aria-hidden className={`${size} flex items-center justify-center rounded-full bg-brand text-sm font-black text-on-brand`}>
      {data.nickname.slice(0, 1).toUpperCase()}
    </span>
  );
}

/**
 * Profilmenü: Auf breiten Bildschirmen als Aufklappmenü in der Kopfzeile,
 * auf dem Handy als Blatt von unten (aus der Leiste am unteren Rand).
 */
export function UserMenu({ data, variant }: { data: UserMenuData; variant: "header" | "bottom" | "sheet" }) {
  const pathname = usePathname();
  // Menü merkt sich die Seite, auf der es geöffnet wurde; nach einem Seitenwechsel ist es zu.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const setOpen = (value: boolean | ((o: boolean) => boolean)) => {
    const next = typeof value === "function" ? value(open) : value;
    setOpenOn(next ? pathname : null);
  };
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const L = data.labels;
  const isTeam = data.role === "team" || data.role === "admin";
  const badgeCount = data.unread + data.requests;

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!open || variant !== "header" || !panel) return;
    function fitViewport() {
      if (!panel) return;
      // Die tatsächliche Position berücksichtigen, auch bei einer höheren Kopfzeile.
      const top = panel.getBoundingClientRect().top;
      panel.style.maxHeight = `${Math.max(0, Math.floor(window.innerHeight - top - 8))}px`;
    }
    fitViewport();
    window.addEventListener("resize", fitViewport);
    window.addEventListener("scroll", fitViewport, { passive: true });
    return () => {
      window.removeEventListener("resize", fitViewport);
      window.removeEventListener("scroll", fitViewport);
    };
  }, [open, variant]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      setOpenOn(null);
      triggerRef.current?.focus();
    }
    function onOutside(e: MouseEvent) {
      // Das Desktop-Menü steckt im verschwommenen Header; eine fixe Klickfläche
      // deckt dort nicht die ganze Seite ab. Auf dem Dokument prüfen, was getroffen wurde.
      const path = e.composedPath();
      const panel = panelRef.current;
      const trigger = triggerRef.current;
      if ((panel && path.includes(panel)) || (trigger && path.includes(trigger))) return;
      setOpenOn(null);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onOutside, true);
    panelRef.current?.querySelector<HTMLElement>("a,button")?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onOutside, true);
    };
  }, [open]);

  const item = (href: string, icon: string, label: string, count = 0) => (
    <Link href={href} onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-tint/5">
      <span aria-hidden className="w-6 text-center text-lg">{icon}</span>
      <span className="flex-1">{label}</span>
      {count > 0 && <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-bold text-on-brand">{count}</span>}
    </Link>
  );

  const panel = (
    <div
      ref={panelRef}
      role="menu"
      aria-label={L.menu}
      className={
        variant === "header"
          ? "absolute right-0 top-12 z-40 max-h-[calc(100dvh-5rem)] w-72 overflow-y-auto overscroll-y-contain rounded-2xl border-[3px] border-ink bg-night-2 shadow-pop p-2 shadow-2xl"
          : "fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto overscroll-y-contain rounded-t-3xl border-t border-line bg-night-2 p-3 pb-[calc(env(safe-area-inset-bottom)+1rem)] shadow-2xl"
      }
    >
      {variant === "bottom" && <div aria-hidden className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-tint/20" />}
      <Link href="/profil" onClick={() => setOpen(false)} className="mb-1 flex items-center gap-3 rounded-xl px-3 py-3 hover:bg-tint/5">
        <Face data={data} size="size-11" />
        <span className="min-w-0">
          <span className="block truncate font-bold">@{data.nickname}</span>
          <span className="text-xs text-cream/60">{L.myProfile}</span>
        </span>
      </Link>
      <div className="my-1 border-t border-line" />
      {isTeam && <>
        {item("/team/messepass-test", "🎟", L.teamPassTest)}
        {data.realMessepass && item("/team/messepass", "🎟", L.teamPassLive)}
        <div className="my-1 border-t border-line" />
      </>}
      {data.canSwitchView && (
        <form action={setViewMode} className="px-3 py-2">
          <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-cream/60">{L.viewAs}</span>
          <span className="flex gap-1.5">
            {([["team", L.viewTeam, !data.view], ["haendler", L.viewDealer, data.view === "haendler"], ["besucher", L.viewVisitor, data.view === "besucher"]] as const).map(([v, label, on]) => (
              <button key={v} name="view" value={v} aria-pressed={on} className={`flex-1 rounded-lg border-2 border-ink px-2 py-1.5 text-sm font-semibold ${on ? "bg-brand text-[#120d17]" : "hover:bg-tint/5"}`}>{label}</button>
            ))}
          </span>
        </form>
      )}
      {data.canSwitchView && <div className="my-1 border-t border-line" />}
      {item("/meine-inserate", "▦", L.myListings)}
      {item("/suchauftraege", "🔎", L.savedSearches)}
      {item("/nachrichten", "✉", L.messages, data.unread)}
      {item(`/u/${data.nickname}/follower`, "👥", L.followers)}
      {item(`/u/${data.nickname}/folgt`, "➜", L.following)}
      {item("/aktivitaet", "🔔", L.requests, data.requests)}
      {item("/profil?tab=abzeichen", "🏅", L.badges)}
      {data.pass && item("/messepass", "🎪", L.pass)}
      <div className="my-1 border-t border-line" />
      {item("/einstellungen", "⚙", L.settings)}
      {item(`/kummerkasten?von=${encodeURIComponent(pathname)}`, "📮", L.feedback)}
      {isTeam && item("/moderation", "⚑", L.moderation, data.reports)}
      {isTeam && item("/team/kummerkasten", "🗂", L.teamFeedback, data.feedback)}
      {isTeam && item("/team/zahlen", "📊", L.teamStats)}
      {isTeam && item("/team/scan-test", "📷", L.teamScanTest)}
      {isTeam && item("/team/termine", "📅", L.teamEvents)}
      {isTeam && item("/team/stationen", "📍", L.teamStations)}
      {isTeam && item("/team/haendler", "🏪", L.teamDealers)}
      {data.role === "admin" && item("/admin", "🛡", L.admin)}
      <form action={signOut}>
        <button type="submit" className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-cream/70 hover:bg-tint/5">
          <span aria-hidden className="w-6 text-center text-lg">⎋</span>
          {L.logout}
        </button>
      </form>
    </div>
  );

  if (variant === "header") {
    return (
      <div className="relative hidden sm:block">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-haspopup="menu"
          className="flex items-center gap-2 rounded-full py-1 pl-1 pr-3 hover:bg-tint/5"
        >
          <span className="relative">
            <Face data={data} size="size-8" />
            {badgeCount > 0 && <span className="absolute -right-1 -top-1 size-3 rounded-full border-2 border-night bg-brand" />}
          </span>
          <span className="max-w-32 truncate text-sm font-semibold">{data.nickname}</span>
          <span aria-hidden className="text-xs">▾</span>
        </button>
        {open && panel}
      </div>
    );
  }

  // Leiste unten: Profilbild führt direkt zum eigenen Profil (das Menü sitzt dort oben rechts)
  if (variant === "bottom") {
    const active = pathname.startsWith("/profil") || pathname.startsWith("/einstellungen");
    return (
      <Link href="/profil" aria-label={L.myProfile} aria-current={active ? "page" : undefined} className="relative flex flex-1 items-center justify-center py-3">
        <span className={`relative rounded-full ${active ? "ring-2 ring-cream ring-offset-1 ring-offset-black" : ""}`}>
          <Face data={data} size="size-[26px]" />
        </span>
      </Link>
    );
  }

  // Menü-Knopf (☰) auf dem eigenen Profil, öffnet das Blatt von unten
  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={L.menu}
        className="relative grid size-11 place-items-center rounded-lg text-cream hover:bg-tint/5"
      >
        <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
        {data.requests + data.reports + data.feedback > 0 && <span className="absolute right-1.5 top-1.5 size-2.5 rounded-full bg-danger" />}
      </button>
      {open && (
        <>
          <button type="button" aria-label={L.close} className="fixed inset-0 z-40 bg-night/70" onClick={() => setOpen(false)} />
          {panel}
        </>
      )}
    </>
  );
}
