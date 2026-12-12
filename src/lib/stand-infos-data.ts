import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { StandInfoRow } from "@/lib/stand-infos";

/** Händlerkonten eines Termins mit ihren eigenen Angaben. Fehlt die Funktion noch in der Datenbank: leere Liste. */
export async function getStandInfoRows(eventId: string): Promise<StandInfoRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("event_stand_infos", { p_event: eventId });
  if (error) {
    console.error("event_stand_infos", error.message);
    return [];
  }
  return Array.isArray(data) ? (data as StandInfoRow[]) : [];
}
