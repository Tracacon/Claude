"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "@/i18n/navigation";
import { getLocale } from "next-intl/server";
import { requireProfile, requireRole } from "@/lib/auth";
import { hasDasKHallPlan } from "@/lib/event-hall-plan";
import { getEvent } from "@/lib/events";
import { UUID_PATTERN } from "@/lib/marketplace";
import { createClient } from "@/lib/supabase/server";

const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const INVITE_CODE = /^[a-z0-9]{16,32}$/;

export type InviteState = { code?: string; error?: "name" | "generic" };

/** Team: Einladungslink für einen Händler erstellen, der in der App eine andere E-Mail-Adresse nutzt */
export async function createDealerInvite(_prev: InviteState, fd: FormData): Promise<InviteState> {
  await requireRole("team", "admin");
  const event = text(fd, "event");
  const name = text(fd, "name").slice(0, 120);
  if (!name) return { error: "name" };
  if (!UUID_PATTERN.test(event)) return { error: "generic" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("dealer_invite_create", { p_event: event, p_name: name });
  if (error || typeof data !== "string") {
    console.error("dealer_invite_create", error?.message);
    return { error: "generic" };
  }
  revalidatePath("/[locale]/team/haendler", "page");
  return { code: data };
}

/** Händler löst den Einladungslink ein und ist danach Händler für den Termin */
export async function redeemDealerInvite(fd: FormData) {
  await requireProfile();
  const code = text(fd, "code").toLowerCase();
  const locale = await getLocale();
  if (!INVITE_CODE.test(code)) return redirect({ href: "/profil", locale });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("dealer_invite_redeem", { p_code: code });
  if (error) console.error("dealer_invite_redeem", error.message);
  revalidatePath("/[locale]/haendler/einladung/[code]", "page");
  if (data !== "ok") return redirect({ href: `/haendler/einladung/${code}`, locale });
  const { data: info } = await supabase.rpc("dealer_invite_info", { p_code: code });
  const eventId = (info as { event_id?: string } | null)?.event_id;
  const ev = eventId ? await getEvent(eventId) : null;
  const href = eventId && ev && hasDasKHallPlan(ev) ? `/termine/${eventId}/haendler-challenge` : "/profil";
  return redirect({ href, locale });
}

export type DealerRequestState = { ok?: boolean; error?: "name" | "note" | "event" | "approved" | "rejected" | "generic" };

/** Mitglied: „Händler werden“ für eine Messe beantragen. Händler ist man erst nach der Freigabe durch das Team. */
export async function requestDealer(_prev: DealerRequestState, fd: FormData): Promise<DealerRequestState> {
  await requireProfile();
  const event = text(fd, "event");
  const name = text(fd, "name").slice(0, 60);
  const note = text(fd, "note").slice(0, 300);
  if (!name) return { error: "name" };
  if (!UUID_PATTERN.test(event)) return { error: "event" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("dealer_request", { p_event: event, p_name: name, p_note: note });
  if (error) console.error("dealer_request", error.message);
  revalidatePath("/[locale]/haendler", "page");
  revalidatePath("/[locale]/team/haendler", "page");
  if (data === "ok") return { ok: true };
  return { error: data === "name" || data === "note" || data === "event" || data === "approved" || data === "rejected" ? data : "generic" };
}

export type DealerDecisionState = { ok?: true; error?: "invalid" | "forbidden" | "generic" };

/** Team: Händler freigeben, ablehnen oder eine Freigabe zurücknehmen */
export async function decideDealer(_previous: DealerDecisionState, fd: FormData): Promise<DealerDecisionState> {
  await requireRole("team", "admin");
  const user = text(fd, "user");
  const event = text(fd, "event");
  const decision = text(fd, "approve");
  if (!UUID_PATTERN.test(user) || !UUID_PATTERN.test(event) || !["0", "1"].includes(decision)) return { error: "invalid" };
  const supabase = await createClient();
  try {
    const { data, error } = await supabase.rpc("team_dealer_decide", { p_user: user, p_event: event, p_approve: decision === "1" });
    if (error || data !== "ok") {
      console.error("team_dealer_decide", error?.message ?? data);
      return { error: error?.code === "42501" ? "forbidden" : data === "invalid" ? "invalid" : "generic" };
    }
  } catch {
    return { error: "generic" };
  }
  revalidatePath("/[locale]/team/haendler", "page");
  revalidatePath("/[locale]/haendler", "page");
  revalidatePath("/[locale]/profil", "page");
  return { ok: true };
}
