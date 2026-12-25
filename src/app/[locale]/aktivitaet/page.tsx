import { AreaHeader } from "@/components/area-navigation";
/* eslint-disable @next/next/no-img-element -- Bilder kommen direkt aus Supabase Storage */
import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Avatar } from "@/components/avatar";
import { FollowButton } from "@/components/follow-button";
import { PushSettings } from "@/components/push-settings";
import { RequestButtons } from "@/components/social-buttons";
import { KasseDecide } from "@/components/kasse/kasse-decide";
import { Link } from "@/i18n/navigation";
import { requireProfile } from "@/lib/auth";
import { postPhotoUrl } from "@/lib/feed-shared";
import { photoUrl } from "@/lib/marketplace";
import { getNotifications, markNotificationsRead, type AppNotification } from "@/lib/notifications";
import { isPushConfigured } from "@/lib/push";

export async function generateMetadata({ params }: PageProps<"/[locale]/aktivitaet">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Activity" });
  return { title: t("title") };
}

/** Aktivität: neue Follower, Folgeanfragen, Likes, Kommentare, Tauschinteresse und Treffer zu Suchaufträgen. */
export default async function ActivityPage({ params }: PageProps<"/[locale]/aktivitaet">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireProfile();
  const items = await getNotifications();
  // Beim Öffnen gilt alles als gelesen; die Markierung "neu" sieht man trotzdem noch einmal
  if (items.some((n) => !n.read)) await markNotificationsRead();
  const t = await getTranslations("Activity");
  const format = await getFormatter();
  const now = new Date();

  const text = (n: AppNotification) => {
    const b = (c: React.ReactNode) => <b className="font-semibold">{c}</b>;
    const nickname = n.actor.nickname;
    switch (n.kind) {
      case "follow": return t.rich("follow", { nickname, b });
      case "follow_request": return t.rich("followRequest", { nickname, b });
      case "follow_accepted": return t.rich("followAccepted", { nickname, b });
      case "like": return t.rich("like", { nickname, b });
      case "comment": return t.rich("comment", { nickname, b, text: n.comment ?? "" });
      case "trade_interest": return t.rich("tradeInterest", { nickname, b, title: n.listing_title ?? "" });
      case "card_like": return t.rich("cardLike", { nickname, b, title: n.listing_title ?? "" });
      case "binder_like": return t.rich("binderLike", { nickname, b, name: n.binder_name ?? "" });
      case "search_match": return t.rich("searchMatch", { nickname, b, title: n.listing_title ?? "", query: n.search_query ?? "" });
      case "kasse_request": return t.rich("kasseRequest", { nickname, b, event: n.kasse?.event_name ?? "" });
      case "kasse_answer": return n.kasse?.status === "denied" ? t.rich("kasseDenied", { nickname, b, event: n.kasse.event_name })
        : n.kasse?.code ? t.rich("kasseCode", { b, event: n.kasse.event_name, code: n.kasse.code,
          until: n.kasse.code_until ? format.dateTime(new Date(n.kasse.code_until), { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" }) : "" })
        : t.rich("kasseUsed", { nickname, b, event: n.kasse?.event_name ?? "" });
    }
  };

  /** Wohin das Antippen des Textes führt: Inserat, Beitrag oder Profil. */
  const target = (n: AppNotification): string | null => {
    if (n.kind === "trade_interest") return n.listing_id ? `/marktplatz/${n.listing_id}#tauschinteresse` : null;
    if (n.kind === "search_match" || n.kind === "card_like") return n.listing_id ? `/marktplatz/${n.listing_id}` : null;
    if (n.kind === "binder_like") return n.binder_id && n.binder_owner_nickname ? `/u/${n.binder_owner_nickname}/binder/${n.binder_id}` : null;
    if (n.kind === "kasse_answer") return n.kasse ? `/team/einlass/${n.kasse.event_id}?tageskasse=1` : null;
    if (n.kind === "kasse_request") return null;
    if (n.kind === "like" || n.kind === "comment") return n.post_id ? `/p/${n.post_id}${n.kind === "comment" ? "#kommentare" : ""}` : null;
    return `/u/${n.actor.nickname}`;
  };

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <AreaHeader title={t("title")} />
      <PushSettings available={isPushConfigured()} compact />
      {items.length === 0 ? (
        <div className="card space-y-2 text-center">
          <p className="font-display text-lg font-semibold">{t("emptyTitle")}</p>
          <p className="text-sm text-cream/70">{t("emptyText")}</p>
        </div>
      ) : (
        <ul className="divide-y divide-tint/10 overflow-hidden rounded-2xl border-[3px] border-ink bg-night-2 shadow-pop">
          {items.map((n) => (
            <li key={n.id} className={`flex items-center gap-3 p-3 ${n.kind === "kasse_request" ? "flex-wrap" : ""} ${n.read ? "" : "bg-brand/[0.07]"}`}>
              <Link href={`/u/${n.actor.nickname}`} className="shrink-0" aria-label={`@${n.actor.nickname}`}>
                <Avatar userId={n.actor.id} avatarId={n.actor.avatar_id} nickname={n.actor.nickname} />
              </Link>
              {(() => {
                const body = (
                  <>
                    <p className="break-words">
                      {text(n)}{" "}
                      <time dateTime={n.created_at} className="whitespace-nowrap text-cream/50">
                        {format.relativeTime(new Date(n.created_at), now)}
                      </time>
                    </p>
                    {!n.read && <span className="sr-only">{t("unread")}</span>}
                  </>
                );
                const href = target(n);
                return href ? (
                  <Link href={href} className="min-w-0 flex-1 text-sm">{body}</Link>
                ) : (
                  <div className="min-w-0 flex-1 text-sm">{body}</div>
                );
              })()}
              {n.kind === "kasse_request" && n.kasse ? (
                <div className="basis-full pl-14"><KasseDecide id={n.kasse.id} status={n.kasse.status} /></div>
              ) : n.kind === "follow_request" && n.request_open ? (
                <RequestButtons userId={n.actor.id} />
              ) : (n.kind === "follow" || n.kind === "follow_accepted") && n.my_follow !== "accepted" ? (
                <FollowButton userId={n.actor.id} initial={n.my_follow ?? "none"} compact />
              ) : (n.kind === "trade_interest" || n.kind === "search_match" || n.kind === "card_like") && n.listing_id ? (
                <Link href={`/marktplatz/${n.listing_id}${n.kind === "trade_interest" ? "#tauschinteresse" : ""}`} className="shrink-0" aria-label={t("openListing")}>
                  {n.listing_cover_id && n.listing_owner_id ? (
                    <img src={photoUrl(n.listing_owner_id, n.listing_cover_id, "thumb")} alt="" className="size-11 rounded-md object-cover" loading="lazy" />
                  ) : (
                    <span className="grid size-11 place-items-center rounded-md bg-night-3 text-lg" aria-hidden>{n.kind === "search_match" ? "🔔" : n.kind === "card_like" ? "❤️" : "🔁"}</span>
                  )}
                </Link>
              ) : n.post_id && n.post_author_id && n.post_cover_id ? (
                <Link href={`/p/${n.post_id}${n.kind === "comment" ? "#kommentare" : ""}`} className="shrink-0" aria-label={t("openPost")}>
                  <img src={postPhotoUrl(n.post_author_id, n.post_cover_id, "thumb")} alt="" className="size-11 rounded-md object-cover" loading="lazy" />
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
