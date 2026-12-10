"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { HeartIcon } from "@/components/icons";
import { useRouter } from "@/i18n/navigation";
import { toggleBinderLike, toggleCardLike } from "@/lib/actions/card-likes";
import { tick } from "@/lib/haptic";

/**
 * Herz für eine Karte (im Binder und beim Inserat). Eigene Karten zeigen nur die Anzahl.
 * small = kleines Herz in der Ecke eines Binderfachs.
 */
export function CardLikeButton({
  listingId,
  ownerId,
  count: initialCount,
  liked: initialLiked,
  mine,
  loggedIn,
  small = false,
  binder = false,
}: {
  listingId: string;
  ownerId: string;
  count: number;
  liked: boolean;
  mine: boolean;
  loggedIn: boolean;
  small?: boolean;
  /** Herz für einen ganzen Binder (listingId ist dann die Kennung des Binders) */
  binder?: boolean;
}) {
  const t = useTranslations("CardLike");
  const router = useRouter();
  const [liked, setLiked] = useState(initialLiked);
  const [count, setCount] = useState(initialCount);
  const [pop, setPop] = useState(false);
  const [, startTransition] = useTransition();

  const size = small ? "size-4" : "size-6";
  const box = small
    ? "absolute bottom-1 right-1 z-[1] flex min-h-7 min-w-7 items-center justify-center gap-0.5 rounded-full bg-night/80 px-1.5 text-[10px] font-bold leading-none text-cream shadow backdrop-blur"
    : "inline-flex items-center gap-1.5 rounded-full border border-tint/20 bg-night-3 px-3.5 py-2 text-sm font-semibold text-cream";

  if (mine) {
    // Eigene Karte: nur zeigen, wie viele Herzen sie hat
    if (count === 0) return null;
    return (
      <span className={`${box} pointer-events-none`} aria-label={t("count", { count })}>
        <HeartIcon className={`${size} text-danger`} filled />
        {count}
      </span>
    );
  }

  function toggle(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!loggedIn) {
      router.push("/anmelden");
      return;
    }
    const next = !liked;
    if (next) {
      tick();
      setPop(true);
      setTimeout(() => setPop(false), 350);
    }
    setLiked(next);
    setCount((n) => Math.max(0, n + (next ? 1 : -1)));
    startTransition(async () => {
      const r = await (binder ? toggleBinderLike : toggleCardLike)(listingId, ownerId);
      if ("error" in r) {
        setLiked(!next);
        setCount((n) => Math.max(0, n + (next ? -1 : 1)));
      } else {
        setLiked(r.liked);
        setCount(r.count);
      }
    });
  }

  return (
    <button
      type="button"
      onClick={toggle}
      onPointerDown={(e) => e.stopPropagation()}
      aria-pressed={liked}
      aria-label={binder ? (liked ? t("unlikeBinder") : t("likeBinder")) : liked ? t("unlike") : t("like")}
      className={box}
    >
      <HeartIcon className={`${size} transition-transform duration-300 ${liked ? "text-danger" : ""} ${pop ? "scale-125" : ""}`} filled={liked} />
      {count > 0 && <span>{count}</span>}
      {!small && count === 0 && <span>{t("like")}</span>}
    </button>
  );
}
