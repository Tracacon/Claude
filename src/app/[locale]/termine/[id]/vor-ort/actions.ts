"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getMyProfile } from "@/lib/auth";
import { UUID_PATTERN } from "@/lib/marketplace";
import { createClient } from "@/lib/supabase/server";

export type TradeActionState = { error?: "unavailable" | "inactive" | "checkin" | "sign_in" | "rate_limited" };

export async function setTradePresence(eventId: string, _previous: TradeActionState, formData: FormData): Promise<TradeActionState> {
  const operation = formData.get("set");
  if (!UUID_PATTERN.test(eventId) || (operation !== "visible" && operation !== "hidden")) return { error: "unavailable" };
  if (!(await getMyProfile())?.nickname) return { error: "sign_in" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("event_trade_set_presence", { p_event: eventId, p_visible: operation === "visible" });
  if (error) return { error: "unavailable" };
  if (data === "inactive" || data === "checkin" || data === "sign_in") return { error: data };
  if (data !== "ready" && data !== "withdrawn") return { error: "unavailable" };
  revalidatePath(`/${await getLocale()}/termine/${eventId}/vor-ort`);
  return {};
}

export async function openTradeChat(eventId: string, _previous: TradeActionState, formData: FormData): Promise<TradeActionState> {
  const target = String(formData.get("target") ?? "");
  if (!UUID_PATTERN.test(eventId) || !UUID_PATTERN.test(target)) return { error: "unavailable" };
  if (!(await getMyProfile())?.nickname) return { error: "sign_in" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("event_trade_open_chat", { p_event: eventId, p_target: target });
  if (error || typeof data !== "string" || !UUID_PATTERN.test(data)) {
    return { error: error?.code === "54000" ? "rate_limited" : "unavailable" };
  }
  return redirect({ href: `/nachrichten/${data}`, locale: await getLocale() });
}
