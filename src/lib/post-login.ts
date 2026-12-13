import "server-only";
import { enterPortal } from "./dealer-portal-server";
import { attachPhysicalVisit } from "@/lib/event-pass/physical-visit";
import { takePendingCheckin } from "@/lib/checkin";
import { takePendingStationOrReturn } from "@/lib/stations";
import { takeFlyerPriceCheck } from "@/lib/event-pass/price-entry";
import { takeBring } from "@/lib/bring-login";
import { createClient } from "@/lib/supabase/server";

export async function postLoginDestination(userId: string, fallbackLocale: string, href?: string) {
  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("nickname, locale")
    .eq("id", userId)
    .maybeSingle<{ nickname: string | null; locale: "de" | "en" }>();
  if (profile?.nickname) await attachPhysicalVisit(userId).catch(() => undefined);
  if (profile?.nickname) await enterPortal();
  const pending = profile?.nickname
    ? (await takePendingCheckin()) ?? (await takePendingStationOrReturn()) ?? (await takeFlyerPriceCheck())
    : null;
  const bring = profile?.nickname ? await takeBring(!pending && href === "/profil") : null;
  return {
    href: pending ?? (href === "/profil" ? bring ?? href : href ?? bring) ?? (profile?.nickname ? "/profil" : "/willkommen"),
    locale: profile?.locale ?? fallbackLocale,
  };
}
