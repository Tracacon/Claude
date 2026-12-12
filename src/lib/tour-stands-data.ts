import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { StandShop } from "@/lib/tour-stands";

/** Händlerkonten eines Termins für den Rundgang. Fehlt die Funktion noch in der Datenbank: leere Liste, Stände bleiben neutral. */
export async function getStandShops(eventId: string): Promise<StandShop[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("event_stand_shops", { p_event: eventId });
  if (error) {
    console.error("event_stand_shops", error.message);
    return [];
  }
  return Array.isArray(data) ? (data as StandShop[]) : [];
}
