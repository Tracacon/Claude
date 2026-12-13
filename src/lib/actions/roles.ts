"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { requireProfile, requireRole } from "@/lib/auth";
import { UUID_PATTERN } from "@/lib/marketplace";
import { BADGE_ROLES, WISHED_ROLES } from "@/lib/roles";
import { takeBring } from "@/lib/bring-login";
import { createClient } from "@/lib/supabase/server";

const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/** Mitglied wählt nach der Anmeldung die gewünschte Rolle. Sponsor, Creator und Händler bestätigt das Team. */
export async function saveRole(fd: FormData) {
  await requireProfile();
  const role = text(fd, "role");
  const locale = await getLocale();
  if (!(WISHED_ROLES as readonly string[]).includes(role)) return redirect({ href: "/rolle?fehler=1", locale });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("role_request_save", { p_role: role });
  if (error) console.error("role_request_save", error.message);
  revalidatePath("/", "layout");
  if (data !== "ok") return redirect({ href: `/rolle?fehler=${data === "decided" ? "entschieden" : "1"}`, locale });
  return redirect({ href: (await takeBring()) ?? (role === "dealer" ? "/haendler" : "/profil"), locale });
}

/** Team: gewünschte Rolle bestätigen oder ablehnen */
export async function decideRole(fd: FormData) {
  await requireRole("team", "admin");
  const user = text(fd, "user");
  if (!UUID_PATTERN.test(user)) return;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("team_role_decide", { p_user: user, p_approve: text(fd, "approve") === "1" });
  if (error || data !== "ok") console.error("team_role_decide", error?.message ?? data);
  revalidatePath("/[locale]/team/rollen", "page");
}

export type BadgeState = { ok?: boolean; error?: "unknown" | "invalid" | "generic" };

/** Team: Abzeichen frei vergeben (on=1) oder entziehen */
export async function setBadge(_prev: BadgeState, fd: FormData): Promise<BadgeState> {
  await requireRole("team", "admin");
  const badge = text(fd, "badge");
  const nickname = text(fd, "nickname").replace(/^@/, "");
  if (!nickname || !(BADGE_ROLES as readonly string[]).includes(badge)) return { error: "invalid" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("team_badge_set", { p_nickname: nickname, p_badge: badge, p_on: text(fd, "on") === "1" });
  if (error) console.error("team_badge_set", error.message);
  revalidatePath("/[locale]/team/rollen", "page");
  if (data === "ok") return { ok: true };
  return { error: data === "unknown" || data === "invalid" ? data : "generic" };
}
