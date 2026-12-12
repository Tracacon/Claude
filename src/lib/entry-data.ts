import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createClient as anonymousClient } from "@supabase/supabase-js";
import { supabaseEnv } from "@/lib/env";
import type { EntryState } from "@/lib/entry-state";

export type PublicEntryState = Omit<EntryState, "issued" | "admitted" | "firstBatch">;
export function readEntry(event: string): Promise<PublicEntryState | null>;
export function readEntry(event: string, rehearsal: boolean, team?: boolean): Promise<EntryState | null>;
export async function readEntry(event: string, rehearsal = false, team = false): Promise<EntryState | null> {
  if (!z.uuid().safeParse(event).success) return null;
  const supabase = rehearsal || team ? await createClient() : (() => {
    const { url, key } = supabaseEnv();
    return anonymousClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  })();
  const result = await supabase.rpc("entry_status", { p_event: event, p_rehearsal: rehearsal, p_team: team });
  if (result.error) throw Error("entry status unavailable");
  return result.data as EntryState | null;
}
