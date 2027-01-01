"use server";

import { z } from "zod";
import { getMyProfile } from "@/lib/auth";
import { ENTRY_MAX_CALL, entryActions, pauseReasons, type EntryResult } from "@/lib/entry-state";
import { PARK_TIME, parkTimesValid, type ParkTimes } from "@/lib/park-monitor";
import {pushEntryWait} from "@/lib/push";
import { createClient } from "@/lib/supabase/server";

const inputSchema = z.object({
  event: z.uuid(),
  rehearsal: z.boolean(),
  desk: z.boolean(),
  action: z.enum(entryActions),
  value: z.number().int().min(-360).max(2147483647).nullable(),
  revision: z.number().int().min(0).max(2147483647),
  request: z.uuid().nullable(),
  firstBatch: z.number().int().min(0).max(ENTRY_MAX_CALL).nullable().optional(),
});

/** Einlass steuern: nur Admins (Entscheidung Daniel, 25.12.2026). Das Team arbeitet an der Tageskasse. */
export async function entryCommand(input: z.input<typeof inputSchema>): Promise<EntryResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { error: "invalid" };
  const profile = await getMyProfile();
  if (profile?.role !== "admin") return { error: "forbidden" };
  const { event, rehearsal, desk, action, value, revision, request, firstBatch } = parsed.data;
  const db = await createClient();
  if(!desk&&action==="issue"&&(await db.rpc("entry_wait_enabled",{p_event:event,p_rehearsal:rehearsal})).data===true)return {error:"digital_wait_required"};
  const { data, error } = await db.rpc("entry_command_v3", {
    p_event: event, p_rehearsal: rehearsal, p_action: action,
    p_value: value, p_revision: revision, p_request: request, p_first_batch: firstBatch ?? null, p_desk: desk,
  });
  if(!error&&data&&!("error" in data)&&!desk&&["open","release","stop","hold","call"].includes(action)){try{await db.rpc("entry_wait_reconcile",{p_event:event,p_rehearsal:rehearsal});if(!rehearsal)pushEntryWait(event);}catch{/* Bestätigte Einlassaktion bleibt gültig. */}}
  return error ? { error: "unavailable" } : data as EntryResult;
}

const parkTime = z.string().regex(PARK_TIME);
const timesSchema = z.object({ event: z.uuid(), early: parkTime.nullable(), regular: parkTime, late: parkTime.nullable(), late16: parkTime.nullable().optional(), ends: parkTime });

/** Einlasszeiten für den Freizeitpark-Monitor speichern */
export async function entryTimesSave(input: z.input<typeof timesSchema>): Promise<{ error: string } | { times: ParkTimes }> {
  const parsed = timesSchema.safeParse(input);
  if (!parsed.success || !parkTimesValid(parsed.data)) return { error: "order" };
  const profile = await getMyProfile();
  if (profile?.role !== "admin") return { error: "forbidden" };
  const { event, early, regular, late, late16, ends } = parsed.data;
  const args = { p_event: event, p_early: early, p_regular: regular, p_late: late, p_ends: ends };
  const { data, error } = await (await createClient()).rpc(
    late16 === undefined ? "entry_times_save" : "entry_times_save_v2",
    late16 === undefined ? args : { ...args, p_late16: late16 });
  if (error?.code === "PGRST202" && late16 !== undefined) return { error: "late16Missing" };
  return error || !data ? { error: "unavailable" } : data as { error: string } | { times: ParkTimes };
}

const reasonSchema = z.object({ event: z.uuid(), rehearsal: z.boolean(), reason: z.enum(pauseReasons).nullable() });

/** Grund der Einlasspause für Monitor und Handys (nur Admins) */
export async function entryReason(input: z.input<typeof reasonSchema>): Promise<{ error: string } | { reason: string | null }> {
  const parsed = reasonSchema.safeParse(input);
  if (!parsed.success) return { error: "invalid" };
  const profile = await getMyProfile();
  if (profile?.role !== "admin") return { error: "forbidden" };
  const { event, rehearsal, reason } = parsed.data;
  const { data, error } = await (await createClient()).rpc("entry_reason_set", { p_event: event, p_rehearsal: rehearsal, p_reason: reason });
  return error || !data ? { error: error?.code === "PGRST202" ? "missing" : "unavailable" } : data as { reason: string | null };
}
