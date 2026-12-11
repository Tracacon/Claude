import "server-only";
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
