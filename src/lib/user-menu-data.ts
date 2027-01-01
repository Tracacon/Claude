import "server-only";
import { cache } from "react";
import { getTranslations } from "next-intl/server";
import type { UserMenuData } from "@/components/user-menu";
import { passPublic } from "@/lib/event-pass/data";
import { getMyProfile } from "@/lib/auth";
import { touchPresence, unreadNotificationCount } from "@/lib/notifications";
import { createClient } from "@/lib/supabase/server";

async function rpcCount(name: string) {
  const supabase = await createClient();
  const { data } = await supabase.rpc(name);
  return Number(data ?? 0);
}

/** Daten fürs Profilmenü (Zahlen, Beschriftungen) – einmal pro Seitenaufruf, für Kopfzeile und Profilseite. */
export const getUserMenu = cache(async () => {
  const [t, profile] = await Promise.all([getTranslations("Nav"), getMyProfile()]);
  const isTeam = profile?.role === "team" || profile?.role === "admin";
  const onboarded = Boolean(profile?.nickname);
  const [reports, feedback, unread, requests, notes, livePass] = await Promise.all([
    isTeam ? rpcCount("open_report_count") : 0,
    isTeam ? rpcCount("new_feedback_count") : 0,
    onboarded ? rpcCount("unread_message_count") : 0,
    onboarded ? rpcCount("pending_follow_request_count") : 0,
    onboarded ? unreadNotificationCount() : 0,
    onboarded ? passPublic() : false,
  ]);
  // Offene Anfragen stehen auch als Benachrichtigung in der Liste; die größere Zahl zählt
  const activity = Math.max(notes, requests);
  const menu: UserMenuData | null =
    profile && profile.nickname
      ? {
          id: profile.id,
          nickname: profile.nickname,
          avatarId: profile.avatar_id,
          role: profile.role,
          canOpenAdmin: (profile.real_role ?? profile.role) === "admin",
          canSwitchView: (profile.real_role ?? profile.role) !== "member",
          view: profile.view ?? null,
          unread,
          requests: activity,
          reports,
          feedback,
          pass: livePass,
          labels: {
            menu: t("menu"),
            dealers: t("dealers"),
            myProfile: t("myProfile"),
            myListings: t("myListings"),
            savedSearches: t("savedSearches"),
            settings: t("settings"),
            feedback: t("feedback"),
            team: t("team"),
            viewAs: t("viewAs"),
            viewTeam: t("viewTeam"),
            viewDealer: t("viewDealer"),
            viewVisitor: t("viewVisitor"),
            pass: t("pass"),
            admin: t("openAdmin"),
            logout: t("logout"),
            profile: t("profile"),
            close: t("close"),
            darkMode: t("darkMode"),
            language: t("language"),
          },
        }
      : null;
  return { t, profile, onboarded, isTeam, reports, feedback, unread, activity, menu };
});

/** Der Präsenzschreibvorgang bleibt abgewartet, blockiert aber nicht zusätzlich
 * nach den parallelen Menüzählern. getMyProfile ist pro Render-Anfrage gecacht. */
export async function getHeaderData() {
  const [data] = await Promise.all([
    getUserMenu(),
    getMyProfile().then(profile => profile?.nickname ? touchPresence() : undefined),
  ]);
  return data;
}
