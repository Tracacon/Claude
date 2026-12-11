"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "@/i18n/navigation";
import { getLocale } from "next-intl/server";
import { requireProfile, requireRole } from "@/lib/auth";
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
  const event = (info as { event_id?: string } | null)?.event_id;
  return redirect({ href: event ? `/termine/${event}/haendler-challenge` : "/profil", locale });
}
