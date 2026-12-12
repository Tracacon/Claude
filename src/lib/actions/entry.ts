"use server";

import { z } from "zod";
import { getMyProfile } from "@/lib/auth";
import { ENTRY_MAX_CALL, entryActions, type EntryResult } from "@/lib/entry-state";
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

export async function entryCommand(input: z.input<typeof inputSchema>): Promise<EntryResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { error: "invalid" };
  const profile = await getMyProfile();
  if (profile?.role !== "team" && profile?.role !== "admin") return { error: "forbidden" };
  const { event, rehearsal, desk, action, value, revision, request, firstBatch } = parsed.data;
  const db = await createClient();
  const { data, error } = await db.rpc("entry_command_v3", {
    p_event: event, p_rehearsal: rehearsal, p_action: action,
    p_value: value, p_revision: revision, p_request: request, p_first_batch: firstBatch ?? null, p_desk: desk,
  });
  return error ? { error: "unavailable" } : data as EntryResult;
}
