"use server";

import { z } from "zod";
import { getMyProfile } from "@/lib/auth";
import { entryActions, type EntryResult } from "@/lib/entry-state";
import { createClient } from "@/lib/supabase/server";

const inputSchema = z.object({
  event: z.uuid(),
  rehearsal: z.boolean(),
  action: z.enum(entryActions),
  value: z.number().int().min(-360).max(2147483647).nullable(),
  revision: z.number().int().min(0).max(2147483647),
  request: z.uuid().nullable(),
});

export async function entryCommand(input: z.input<typeof inputSchema>): Promise<EntryResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { error: "invalid" };
  const profile = await getMyProfile();
  if (profile?.role !== "team" && profile?.role !== "admin") return { error: "forbidden" };
  const { event, rehearsal, action, value, revision, request } = parsed.data;
  const db = await createClient();
  const { data, error } = await db.rpc("entry_command", {
    p_event: event, p_rehearsal: rehearsal, p_action: action,
    p_value: value, p_revision: revision, p_request: request,
  });
  return error ? { error: "unavailable" } : data as EntryResult;
}
