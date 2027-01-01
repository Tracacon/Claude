import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getMyProfile } from "@/lib/auth";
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
  const args = { p_event: event, p_rehearsal: rehearsal, p_team: team, p_desk: desk };
  // v4 bringt den Grund der Pause mit; ohne 20261225220000_einlass_ordnen.sql bleibt es bei v3.
  let result = await supabase.rpc(desk ? "desk_wait_entry_status" : "entry_status_v4", args);
  if (desk && result.error?.code === "PGRST202") result = await supabase.rpc("entry_status_v4", args);
  if (result.error?.code === "PGRST202") result = await supabase.rpc("entry_status_v3", args);
  if (result.error) throw Error("entry status unavailable");
  if(!desk&&result.data){const flag=await supabase.rpc("entry_wait_enabled",{p_event:event,p_rehearsal:rehearsal});return {...result.data,entryDigitalWait:flag.data===true} as EntryState;}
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

export type MonitorFigure = { id: string; name: string };
/** Vom Team freigegebene Figuren der Gäste */
export async function readMonitorFigures(event: string): Promise<MonitorFigure[]> {
  const profile = await getMyProfile();
  if (!profile || !["team", "admin"].includes(profile.role)) return [];
  const result = await (await createClient()).rpc("monitor_figures_shown", { p_event: event });
  if (result.error) throw Error("monitor figures unavailable");
  return (result.data as MonitorFigure[] | null) ?? [];
}

/** Bild einer Figur als Base64; `team` erlaubt angemeldeten Teammitgliedern auch ungeprüfte */
export async function readMonitorFigurePicture(event: string, figure: string, team: boolean): Promise<string | null> {
  const profile = await getMyProfile();
  if (!profile || !["team", "admin"].includes(profile.role)) return null;
  const client = await createClient();
  const result = team ? await client.rpc("monitor_figure_picture", { p_figure: figure })
    : await client.rpc("monitor_figure_picture_display", { p_event: event, p_figure: figure });
  if (result.error) throw Error("monitor figure unavailable");
  return result.data as string | null;
}
