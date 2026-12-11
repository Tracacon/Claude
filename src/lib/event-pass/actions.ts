"use server";

import { revalidatePath } from "next/cache";
import { getMyProfile } from "@/lib/auth";
import { serviceClient } from "@/lib/service";
import { browserHash, passConfigured, rounds, serverToken, validOnSiteCode, verifyClaim } from "./data";
import { isUuid } from "./model";

export async function preparePass() {
  if (passConfigured()) await serverToken(true);
}

export async function registerPass(_: string, form: FormData) {
  const token = await serverToken();
  const code = String(form.get("code") ?? "");
  if (!token || !passConfigured()) return "unavailable";
  if (code.length > 32) return "code";
  const round = (await rounds()).find(r => validOnSiteCode(r.bucket, code));
  if (!round) return "code";
  const { error, data } = await serviceClient().rpc("event_pass_register", { p_round: round.id, p_hash: browserHash(token) });
  if (error) return "unavailable";
  revalidatePath("/[locale]/messepass", "page");
  return typeof data === "string" ? data : "unavailable";
}

export async function operateDraw(_: string, form: FormData) {
  const profile = await getMyProfile();
  if (!profile || !["team", "admin"].includes(profile.role) || !passConfigured()) return "unavailable";
  const roundId = String(form.get("round") ?? "");
  const id = String(form.get("id") ?? "");
  const action = String(form.get("action") ?? "");
  const revision = String(form.get("revision") ?? "");
  const name = String(form.get("name") ?? "").trim();
  if (!isUuid(roundId) || !isUuid(id) || !/^\d{1,8}$/.test(revision) ||
      !["add", "draw", "absent", "claimed"].includes(action)) return "unavailable";
  if (!(await rounds()).some(r => r.id === roundId)) return "unavailable";
  if (action === "add" && (name.length < 1 || name.length > 90)) return "unavailable";
  if (action === "claimed") {
    const code = String(form.get("proof") ?? "");
    if (form.get("admission") !== "checked" || !/^[\da-fA-F]{8}$/.test(code.trim()) || !(await verifyClaim(id, roundId, code))) return "proof";
  }
  const { data, error } = await serviceClient().rpc("event_pass_manage", {
    p_round: roundId, p_revision: Number(revision), p_action: action, p_id: id, p_name: name || null,
  });
  revalidatePath("/[locale]/team/messepass", "page");
  return !error && typeof data === "string" ? data : "unavailable";
}
