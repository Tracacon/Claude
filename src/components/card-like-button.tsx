"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { HeartIcon } from "@/components/icons";
import { LiquidHeart } from "@/components/motion/liquid-heart";
import { useRouter } from "@/i18n/navigation";
import { toggleBinderLike, toggleCardLike } from "@/lib/actions/card-likes";
import { tick } from "@/lib/haptic";
import { currentLike, rememberLike } from "@/lib/like-memory";

/**
 * Herz für eine Karte (im Binder und beim Inserat). Eigene Karten zeigen nur die Anzahl.
 * small = kleines Herz in der Ecke eines Binderfachs; compact = eigener Platz in der Inseratskachel.
 */
export function CardLikeButton({
  listingId,
  ownerId,
  count: initialCount,
  liked: initialLiked,
  mine,
  loggedIn,
  small = false,
  compact = false,
  binder = false,
}: {
  listingId: string;
  ownerId: string;
  count: number;
  liked: boolean;
  mine: boolean;
  loggedIn: boolean;
  small?: boolean;
  /** Herz mit sichtbarer Anzahl (auch 0), in einer Kachel mit eigenem Bedienbereich. */
  compact?: boolean;
  /** Herz für einen ganzen Binder (listingId ist dann die Kennung des Binders) */
  binder?: boolean;
}) {
  const t = useTranslations("CardLike");
  const locale = useLocale();
  const router = useRouter();
  const [liked, setLiked] = useState(() => currentLike(listingId, { liked: initialLiked, count: initialCount }).liked);
  const [count, setCount] = useState(() => currentLike(listingId, { liked: initialLiked, count: initialCount }).count);
  const [pop, setPop] = useState(false);
  const [pending, startTransition] = useTransition();

  const size = small ? "size-4" : compact ? "size-5" : "size-6";
  const box = small
    ? "absolute bottom-1 right-1 z-[1] flex min-h-7 min-w-7 items-center justify-center gap-0.5 rounded-full bg-night/80 px-1.5 text-[10px] font-bold leading-none text-cream shadow backdrop-blur"
    : compact
      ? "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-lg px-1 text-xs font-semibold text-cream tabular-nums"
      : "inline-flex items-center gap-1.5 rounded-full border border-tint/20 bg-night-3 px-3.5 py-2 text-sm font-semibold text-cream";

  if (mine) {
    // Eigene Karte: nur zeigen, wie viele Herzen sie hat
    if (count === 0 && !compact) return null;
    return (
      <span className={`${box} pointer-events-none`} aria-label={t("count", { count })}>
        <HeartIcon className={`${size} ${count > 0 ? "text-danger" : "text-cream/60"}`} filled={count > 0} />
        {count}
      </span>
    );
  }

  function toggle(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!loggedIn) {
      // Like after login, not automatically: open the same card or collector again.
      const target = binder ? null : `karte-${listingId}`;
      if (target) window.location.assign(`/${locale}/weiter/${target}`);
      else router.push("/anmelden");
      return;
    }
    if (pending) return;
    const next = !liked;
    if (next) {
      tick();
      setPop(true);
      setTimeout(() => setPop(false), 350);
    }
    setLiked(next);
    setCount((n) => Math.max(0, n + (next ? 1 : -1)));
    startTransition(async () => {
      try {
        const r = await (binder ? toggleBinderLike : toggleCardLike)(listingId, ownerId);
        if (!("error" in r)) {
          setLiked(r.liked);
          setCount(r.count);
          rememberLike(listingId, r);
          return;
        }
      } catch {
        // Auch bei einem Netzfehler zum letzten bestätigten Zustand zurückkehren.
      }
      setLiked(!next);
      setCount((n) => Math.max(0, n + (next ? -1 : 1)));
    });
  }

  const actionLabel = binder ? (liked ? t("unlikeBinder") : t("likeBinder")) : liked ? t("unlike") : t("like");
  return (
    <button
      type="button"
      disabled={pending}
      onClick={toggle}
      onPointerDown={(e) => e.stopPropagation()}
      aria-pressed={liked}
      aria-label={compact ? `${actionLabel} · ${t("count", { count })}` : actionLabel}
      className={`${box} ${compact ? "hover:bg-night-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-70" : ""}`}
    >
      <LiquidHeart className={`${size} transition-transform duration-300 ${liked ? "text-danger" : ""} ${pop ? "scale-125" : ""}`} filled={liked} />
      {(compact || count > 0) && <span>{count}</span>}
      {!small && !compact && count === 0 && <span>{t("like")}</span>}
    </button>
  );
}
