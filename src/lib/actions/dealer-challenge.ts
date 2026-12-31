"use server";

import { revalidatePath } from "next/cache";
import { requireProfile, requireRole } from "@/lib/auth";
import { APPLY_ERRORS, DEALER_AVATAR_BUCKET, DEALER_TEMPLATE_BUCKET, type ApplyError } from "@/lib/dealer-challenge";
import { dealerChallengeEnabled } from "@/lib/event-feature-availability";
import { UUID_PATTERN } from "@/lib/marketplace";
import { createClient } from "@/lib/supabase/server";

export type ApplyState = { ok?: boolean; error?: ApplyError };

const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/** Händler meldet sich für die Challenge eines Termins an (Bilder sind schon hochgeladen) */
export async function applyDealerChallenge(_prev: ApplyState, fd: FormData): Promise<ApplyState> {
  await requireProfile();
  const event = text(fd, "event");
  const avatar = text(fd, "avatar");
  const template = text(fd, "template");
  if (!UUID_PATTERN.test(event) || !dealerChallengeEnabled(event)) return { error: "event" };
  if (!UUID_PATTERN.test(avatar) || !UUID_PATTERN.test(template)) return { error: "photo" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("dealer_challenge_apply", {
    p_event: event,
    p_stand: Number.parseInt(text(fd, "stand"), 10) || 0,
    p_name: text(fd, "name").slice(0, 40),
    p_avatar: avatar,
    p_template: template,
    p_consent: fd.get("consent") === "on",
  });
  if (error) {
    console.error("dealer_challenge_apply", error.message);
    return { error: "generic" };
  }
  if (data !== "ok") return { error: (APPLY_ERRORS as readonly string[]).includes(data) ? (data as ApplyError) : "generic" };
  revalidatePath("/[locale]/termine/[id]", "layout");
  revalidatePath("/[locale]/team/haendler-challenge", "page");
  return { ok: true };
}

/** Händler zieht die Teilnahme zurück: Eintrag und beide Bilder (auch die Legetrick-Vorlage) werden gelöscht */
export async function withdrawDealerChallenge(fd: FormData) {
  await requireProfile();
  const event = text(fd, "event");
  if (!UUID_PATTERN.test(event)) return;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("dealer_challenge_withdraw", { p_event: event });
  if (error) {
    console.error("dealer_challenge_withdraw", error.message);
    return;
  }
  const paths = data as { avatar: string; template: string } | null;
  if (paths) {
    await Promise.all([
      supabase.storage.from(DEALER_AVATAR_BUCKET).remove([paths.avatar]),
      supabase.storage.from(DEALER_TEMPLATE_BUCKET).remove([paths.template]),
    ]);
  }
  revalidatePath("/[locale]/termine/[id]", "layout");
  revalidatePath("/[locale]/team/haendler-challenge", "page");
}

/** Team: Anmeldung freigeben (QR-Station entsteht automatisch) oder ablehnen */
export async function reviewDealerChallenge(fd: FormData) {
  await requireRole("team", "admin");
  const id = text(fd, "id");
  if (!UUID_PATTERN.test(id)) return;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("dealer_challenge_review", { p_entry: id, p_approve: fd.get("approve") === "1" });
  if (error || data !== "ok") console.error("dealer_challenge_review", error?.message ?? data);
  revalidatePath("/[locale]/team/haendler-challenge", "page");
  revalidatePath("/[locale]/team/stationen", "page");
  revalidatePath("/[locale]/termine/[id]", "layout");
}

export type ChallengeBonusState = { status?: "ok" | "invalid" | "error"; amount?: number };

export async function saveDealerChallengeBonus(_prev: ChallengeBonusState, fd: FormData): Promise<ChallengeBonusState> {
  await requireRole("admin");
  const event = text(fd, "event");
  const value = text(fd, "scans");
  if (!UUID_PATTERN.test(event) || !/^\d{1,3}$/.test(value) || Number(value) > 500) return { status: "invalid" };
  const amount = Number(value);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("set_dealer_challenge_scan_bonus", { p_event: event, p_scans: amount });
  if (error || data !== true) return { status: "error" };
  revalidatePath("/[locale]/team/haendler-challenge", "page");
  revalidatePath("/[locale]/termine/[id]", "layout");
  revalidatePath("/[locale]/stationen/[code]", "page");
  return { status: "ok", amount };
}
