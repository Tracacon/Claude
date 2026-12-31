import "server-only";
import { isSupabaseConfigured } from "@/lib/env";
import { cache } from "react";
import { hasServiceKey, serviceClient } from "@/lib/service";
import { dealerChallengeEnabled, NYCS_2027_EVENT_ID } from "@/lib/event-feature-availability";
import { createClient } from "@/lib/supabase/server";
import type { ChallengeBoard } from "@/lib/dealer-challenge";

/** Freigegebene Händler eines Termins; angemeldet zusätzlich der eigene Fortschritt. Fehler → null. */
export async function getChallengeBoard(eventId: string): Promise<ChallengeBoard | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("dealer_challenge_board", { p_event: eventId });
  if (error) {
    console.error("dealer_challenge_board", error.message);
    return null;
  }
  return data as ChallengeBoard;
}

/** Legacy challenge QR codes must not turn into a guest check-in or reward at the canceled event.
 *  Normal stations are unaffected. Where no service credential is configured, authenticated
 *  requests still use the existing progress RPC. No station or figure records are modified.
 */
export const pausedDealerChallengeStation = cache(async (code: string): Promise<boolean> => {
  if (hasServiceKey()) {
    try {
      const { data, error } = await serviceClient().from("dealer_challenge_entries")
        .select("id,event_stations!inner(code)")
        .eq("event_id", NYCS_2027_EVENT_ID).eq("event_stations.code", code).limit(1);
      if (!error) return Boolean(data?.length);
    } catch { /* use the existing authenticated lookup */ }
  }
  if (!isSupabaseConfigured()) return false;
  try {
    const supabase = await createClient();
    const { data } = await supabase.rpc("dealer_challenge_progress", { p_code: code });
    const event = (data as { event_id?: string } | null)?.event_id;
    return typeof event === "string" && !dealerChallengeEnabled(event);
  } catch {
    return false;
  }
});
