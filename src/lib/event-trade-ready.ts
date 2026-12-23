import "server-only";
import { UUID_PATTERN } from "@/lib/marketplace";
import { createClient } from "@/lib/supabase/server";

/** Liefert ausschließlich das Freigabesignal. Ohne DB-Migration bleibt der Einstieg unsichtbar. */
export async function eventTradeAvailable(eventId: string): Promise<boolean> {
  if (!UUID_PATTERN.test(eventId)) return false;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("event_trade_available", { p_event: eventId });
    return !error && data === true;
  } catch {
    return false;
  }
}
