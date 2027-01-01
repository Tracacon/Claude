"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { requireProfile, requireRole } from "@/lib/auth";
import { mapDbError } from "@/lib/db-errors";
import { FEEDBACK_KINDS, FEEDBACK_STATUSES, cleanFeedbackPage, describeDevice } from "@/lib/feedback";
import { UUID_PATTERN } from "@/lib/marketplace";
import { createClient } from "@/lib/supabase/server";

export type FeedbackState = { ok?: boolean; error?: string; values?: { kind: string; body: string } };

/** Kummerkasten: Idee, Fehler oder Sonstiges einschicken. */
export async function submitFeedback(_prev: FeedbackState, formData: FormData): Promise<FeedbackState> {
  await requireProfile();
  const kind = String(formData.get("kind") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  // Bei einem Fehler bleibt das Geschriebene im Formular stehen
  const values = { kind, body: body.slice(0, 2000) };
  if (!(FEEDBACK_KINDS as readonly string[]).includes(kind)) return { error: "feedback_kind_required", values };
  if (body.length < 3) return { error: "feedback_too_short", values };
  if (body.length > 2000) return { error: "too_long", values };

  const page = cleanFeedbackPage(String(formData.get("page") ?? ""));
  const device = describeDevice((await headers()).get("user-agent"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_feedback", { p_kind: kind, p_body: body, p_page: page, p_device: device });
  if (error) return { error: mapDbError(error), values };
  revalidatePath("/[locale]/kummerkasten", "page");
  return { ok: true };
}

/** Fürs Team: Einsendung als neu, angesehen oder erledigt markieren (mit optionaler interner Notiz). */
export async function setFeedbackStatus(_prev: FeedbackState, formData: FormData): Promise<FeedbackState> {
  await requireRole("team", "admin");
  const id = String(formData.get("feedbackId") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!UUID_PATTERN.test(id) || !(FEEDBACK_STATUSES as readonly string[]).includes(status)) return { error: "generic" };
  const note = String(formData.get("note") ?? "").trim().slice(0, 1000);

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_feedback_status", { p_id: id, p_status: status, p_note: note || null });
  if (error) return { error: mapDbError(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}
