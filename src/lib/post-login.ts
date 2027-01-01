import "server-only";
import { enterPortal } from "./dealer-portal-server";
import { attachPhysicalVisit, visitRewardDestination } from "@/lib/event-pass/physical-visit";
import { takePendingCheckin } from "@/lib/checkin";
import { takePendingStationOrReturn } from "@/lib/stations";
import { takeFlyerPriceCheck } from "@/lib/event-pass/price-entry";
import { takeBring } from "@/lib/bring-login";
import { takeDeskWait } from "@/lib/desk-wait-return";
import { createClient } from "@/lib/supabase/server";

export async function postLoginDestination(userId: string, fallbackLocale: string, href?: string) {
  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("nickname, locale")
    .eq("id", userId)
    .maybeSingle<{ nickname: string | null; locale: "de" | "en" }>();
  const reward = profile?.nickname ? await attachPhysicalVisit(userId).catch(() => null) : null;
  if (profile?.nickname) await enterPortal();
  const pending = profile?.nickname
    ? (await takePendingCheckin()) ?? (await takePendingStationOrReturn()) ?? (await takeFlyerPriceCheck())
    : null;
  const bring = profile?.nickname ? await takeBring() : null;
  const deskWait = profile?.nickname && !pending ? await takeDeskWait() : null;
  return {
    href: visitRewardDestination(reward, pending ?? deskWait ?? (href === "/profil" ? bring ?? href : href ?? bring))
      ?? (profile?.nickname ? "/profil" : "/willkommen"),
    locale: profile?.locale ?? fallbackLocale,
  };
}
