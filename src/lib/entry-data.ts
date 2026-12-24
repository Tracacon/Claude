import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createClient as anonymousClient } from "@supabase/supabase-js";
import { supabaseEnv } from "@/lib/env";
import type { EntryState } from "@/lib/entry-state";
import type { ParkTimes } from "@/lib/park-monitor";

export type PublicEntryState = Omit<EntryState, "issued" | "admitted" | "firstBatch" | "missed" | "replacementSlots" | "waitingAtDoor">;
function publicDb() {
  const { url, key } = supabaseEnv();
  return anonymousClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function readEntry(event: string): Promise<PublicEntryState | null>;
export function readEntry(event: string, rehearsal: boolean, team?: boolean, desk?: boolean): Promise<EntryState | null>;
export async function readEntry(event: string, rehearsal = false, team = false, desk = false): Promise<EntryState | null> {
  if (!z.uuid().safeParse(event).success) return null;
  const supabase = rehearsal || team ? await createClient() : publicDb();
  const result = await supabase.rpc("entry_status_v3", { p_event: event, p_rehearsal: rehearsal, p_team: team, p_desk: desk });
  if (result.error) throw Error("entry status unavailable");
  return result.data as EntryState | null;
}

export async function readEntryTicket(event: string, desk: boolean, number: number): Promise<boolean> {
  const result = await publicDb().rpc("entry_ticket_ready", { p_event: event, p_desk: desk, p_number: number });
  if (result.error) throw Error("entry status unavailable");
  return result.data === true;
}

/** Einlasszeiten für den Freizeitpark-Monitor; null = noch keine gespeichert */
export async function readParkTimes(event: string): Promise<ParkTimes | null> {
  const result = await publicDb().rpc("entry_times_get", { p_event: event });
  if (result.error) throw Error("entry times unavailable");
  return result.data as ParkTimes | null;
}
