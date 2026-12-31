"use client";
/* eslint-disable @next/next/no-img-element -- Profilbild aus Supabase Storage */

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import { mainSection } from "@/lib/nav-history";
import { signOut } from "@/lib/actions/auth";
import { setViewMode } from "@/lib/actions/view-mode";
import { avatarUrl } from "@/lib/social";
import { LanguageRow } from "./language-switch";
import { ThemeRow } from "./theme-toggle";
import { AreaIcon, type AreaIconName } from "./area-icons";

export type UserMenuData = {
  id: string;
  nickname: string;
  avatarId: string | null;
  role: "member" | "team" | "admin";
  /** Team/Admin darf die Ansicht wechseln; view = gerade gewählte Ansicht */
  canSwitchView?: boolean;
  /** Zugriff aus der echten Rolle, auch während einer Vorschau. */
  canOpenAdmin?: boolean;
  view?: "haendler" | "besucher" | null;
  unread: number;
  requests: number;
  reports: number;
  feedback: number;
  /** Messepass ist öffentlich eingeschaltet (EVENT_PASS_ENABLED): Eintrag „Messepass“ zeigen */
  pass?: boolean;
  labels: Record<
    | "menu" | "dealers" | "myProfile" | "myListings" | "savedSearches" | "settings" | "feedback" | "team"
    | "viewAs" | "viewTeam" | "viewDealer" | "viewVisitor" | "pass" | "admin" | "logout" | "profile" | "close" | "darkMode" | "language",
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
export function UserMenu({ data, variant, bottomLabel, bottomActive }: { data: UserMenuData; variant: "header" | "bottom" | "sheet"; bottomLabel?: string; bottomActive?: boolean }) {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const section = mainSection(pathname + (query ? "?" + query : ""), data.nickname);
  // Menü merkt sich die Seite, auf der es geöffnet wurde; nach einem Seitenwechsel ist es zu.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const menuContext = pathname + "?" + query + ":" + (data.view ?? "team");
  const open = openOn === menuContext;
  const setOpen = (value: boolean | ((o: boolean) => boolean)) => {
    const next = typeof value === "function" ? value(open) : value;
    setOpenOn(next ? menuContext : null);
  };
  const panelId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const L = data.labels;
  const isTeam = data.role === "team" || data.role === "admin";
  // Punkt am Menü nur für das, was im Menü selbst steckt (Nachrichten und Aktivität haben eigene Symbole)
  const badgeCount = data.reports + data.feedback;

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
    window.addEventListener("scroll", fitViewport, { passive: true, capture: true });
    return () => {
      window.removeEventListener("resize", fitViewport);
      window.removeEventListener("scroll", fitViewport, true);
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

  const item = (href: string, icon: AreaIconName, label: string, count = 0) => (
    <Link href={href} onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-3 rounded-xl px-2.5 py-1.5 text-sm font-bold outline-offset-[-2px] hover:bg-tint/5 focus-visible:outline-2 focus-visible:outline-brand-ink">
      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand/12 text-brand-ink"><AreaIcon name={icon} /></span>
      <span className="min-w-0 flex-1 break-words">{label}</span>
      {count > 0 && <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-bold text-on-brand">{count}</span>}
    </Link>
  );

  const panel = (
    <div
      data-no-nav-gesture data-no-swipe
      ref={panelRef}
      id={panelId}
      role="region"
      aria-label={L.menu}
      className={
        variant === "header"
          ? "absolute right-0 top-12 z-40 max-h-[calc(100dvh-5rem)] w-[min(20rem,calc(100vw-2rem))] overflow-y-auto overscroll-y-contain rounded-2xl border-2 border-ink bg-night-2 p-2 shadow-pop"
          : "fixed inset-x-0 bottom-0 z-50 max-h-[min(88dvh,calc(100dvh-env(safe-area-inset-top)-1rem))] overflow-y-auto overscroll-y-contain rounded-t-3xl border-t border-line bg-night-2 p-3 pb-[calc(env(safe-area-inset-bottom)+1rem)] shadow-2xl"
      }
    >
      <div className="flex items-center gap-1">
      <Link href="/profil" onClick={() => setOpen(false)} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2.5 py-2 hover:bg-tint/5">
        <Face data={data} size="size-11" />
        <span className="min-w-0">
          <span className="block truncate font-bold">@{data.nickname}</span>
          <span className="text-xs text-cream/60">{L.myProfile}</span>
        </span>
      </Link>
        <button type="button" aria-label={L.close} onClick={() => { setOpen(false); triggerRef.current?.focus(); }} className="grid size-11 shrink-0 place-items-center rounded-full text-cream/75 hover:bg-tint/5"><AreaIcon name="close" /></button>
      </div>
      <div className="my-1 border-t border-line" />
      {/* Ganz oben: ?weitere=1 zeigt auch freigegebenen Händlern die Messen und Tische statt nur ihr Profil */}
      {item("/haendler?weitere=1", "shop", L.dealers)}
      <div className="my-1 border-t border-line" />
      {data.canSwitchView && (
        <form action={setViewMode} className="px-3 py-2">
          <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-cream/60">{L.viewAs}</span>
          <span className="grid grid-cols-3 gap-1.5">
            {([["team", L.viewTeam, !data.view], ["haendler", L.viewDealer, data.view === "haendler"], ["besucher", L.viewVisitor, data.view === "besucher"]] as const).map(([v, label, on]) => (
              <button key={v} name="view" value={v} aria-pressed={on} className={`min-h-11 break-words rounded-lg border px-1 text-xs font-extrabold ${on ? "border-brand-ink/60 bg-brand text-on-brand" : "border-line hover:bg-tint/5"}`}>{label}</button>
            ))}
          </span>
          {data.canOpenAdmin && (
            <button type="submit" name="view" value="admin" className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-line px-3 py-2 text-sm font-bold text-cream hover:bg-tint/5">
              <AreaIcon name="shield" />{L.admin}
            </button>
          )}
        </form>
      )}
      {data.canSwitchView && <div className="my-1 border-t border-line" />}
      {item("/meine-inserate", "cards", L.myListings)}
      {item("/suchauftraege", "search", L.savedSearches)}
      {data.pass && item("/messepass", "ticket", L.pass)}
      <div className="my-1 border-t border-line" />
      {item("/einstellungen", "sliders", L.settings)}
      {item(`/kummerkasten?von=${encodeURIComponent(pathname)}`, "message", L.feedback)}
      {/* Am Computer stehen beide schon sichtbar in der Kopfzeile */}
      {variant === "sheet" && <ThemeRow label={L.darkMode} />}
      {variant === "sheet" && <LanguageRow label={L.language} />}
      {/* Team: ein Eintrag, die Übersicht /team führt zu allen Team-Seiten */}
      {isTeam && item("/team", "team", L.team, data.reports + data.feedback)}
      <form action={signOut}>
        <button type="submit" className="flex min-h-11 w-full items-center gap-3 rounded-xl px-2.5 py-1.5 text-left text-sm font-bold text-cream/75 hover:bg-tint/5">
          <span className="grid size-8 shrink-0 place-items-center"><AreaIcon name="logout" /></span>
          {L.logout}
        </button>
      </form>
    </div>
  );

  if (variant === "header") {
    return (
      <div className="relative hidden md:flex md:items-center">
        <Link href="/profil" aria-label={L.myProfile} aria-current={section === "profile" ? "page" : undefined} onClick={() => setOpen(false)} className="relative grid size-11 shrink-0 place-items-center rounded-full hover:bg-tint/5">
          <span className={section === "profile" ? "rounded-full ring-2 ring-brand ring-offset-2 ring-offset-night" : "rounded-full"}>
            <Face data={data} size="size-8" />
          </span>
          {badgeCount > 0 && <span className="absolute right-1 top-1 size-3 rounded-full border-2 border-night bg-brand" />}
        </Link>
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label={`${L.menu} · ${data.nickname}`}
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          className="flex min-h-11 min-w-8 items-center gap-1 rounded-full px-1 hover:bg-tint/5"
        >
          <span className="sr-only max-w-24 truncate text-sm font-semibold xl:not-sr-only">{data.nickname}</span>
          <span aria-hidden className="text-xs">▾</span>
        </button>
        {open && panel}
      </div>
    );
  }

  // Leiste unten: Profilbild führt direkt zum eigenen Profil (das Menü sitzt dort oben rechts)
  if (variant === "bottom") {
    const active = bottomActive ?? section === "profile";
    return (
      <Link href="/profil" aria-label={L.myProfile} aria-current={active ? "page" : undefined} className="relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-0.5 py-2.5 font-semibold text-cream">
        <span className={`relative rounded-full ${active ? "ring-2 ring-cream ring-offset-1 ring-offset-black" : ""}`}>
          <Face data={data} size="size-6" />
        </span>
        {bottomLabel && <span className="text-[11px] leading-4">{bottomLabel}</span>}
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
        aria-controls={open ? panelId : undefined}
        aria-label={L.menu}
        className="relative grid size-11 place-items-center rounded-lg text-cream hover:bg-tint/5"
      >
        <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
        {badgeCount > 0 && <span className="absolute right-1.5 top-1.5 size-2.5 rounded-full bg-danger" />}
      </button>
      {open && (
        <>
          <button data-no-nav-gesture data-no-swipe type="button" aria-label={L.close} tabIndex={-1} aria-hidden="true" className="fixed inset-0 z-40 bg-black/55" onClick={() => setOpen(false)} />
          {panel}
        </>
      )}
    </>
  );
}
