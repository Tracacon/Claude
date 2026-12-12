import "server-only";
import { cache } from "react";
import { getTranslations } from "next-intl/server";
import type { UserMenuData } from "@/components/user-menu";
import { passPublic } from "@/lib/event-pass/data";
import { getMyProfile } from "@/lib/auth";
import { unreadNotificationCount } from "@/lib/notifications";
import { hasServiceKey } from "@/lib/service";
import { createClient } from "@/lib/supabase/server";

async function rpcCount(name: string) {
  const supabase = await createClient();
  const { data } = await supabase.rpc(name);
  return Number(data ?? 0);
}

/** Daten fürs Profilmenü (Zahlen, Beschriftungen) – einmal pro Seitenaufruf, für Kopfzeile und Profilseite. */
export const getUserMenu = cache(async () => {
  const t = await getTranslations("Nav");
  const profile = await getMyProfile();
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
          canSwitchView: (profile.real_role ?? profile.role) !== "member",
          view: profile.view ?? null,
          realMessepass: isTeam && hasServiceKey(),
          unread,
          requests: activity,
          reports,
          feedback,
          pass: livePass,
          labels: {
            menu: t("menu"),
            myProfile: t("myProfile"),
            myListings: t("myListings"),
            savedSearches: t("savedSearches"),
            messages: t("messages"),
            followers: t("followers"),
            following: t("following"),
            requests: t("requests"),
            badges: t("badges"),
            settings: t("settings"),
            moderation: t("moderation"),
            feedback: t("feedback"),
            teamFeedback: t("teamFeedback"),
            teamStats: t("teamStats"),
            teamScanTest: t("teamScanTest"),
            teamEvents: t("teamEvents"),
            teamPassTest: t("teamPassTest"),
            teamStations: t("teamStations"),
            teamDealers: t("teamDealers"),
            viewAs: t("viewAs"),
            viewTeam: t("viewTeam"),
            viewDealer: t("viewDealer"),
            viewVisitor: t("viewVisitor"),
            pass: t("pass"),
            teamPassLive: t("teamPassLive"),
            admin: t("admin"),
            logout: t("logout"),
            profile: t("profile"),
            close: t("close"),
          },
        }
      : null;
  return { profile, onboarded, isTeam, reports, unread, activity, menu };
});
