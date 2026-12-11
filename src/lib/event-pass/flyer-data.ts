import "server-only";
import { serviceClient } from "@/lib/service";
import type { Round } from "./model";
import type { RoundTally } from "./flyer-model";

export async function flyerPrizeNames(round?: Round) {
  if (!round) return [];
  const { data } = await serviceClient().from("event_pass_prizes")
    .select("name").eq("round_id", round.id).eq("flyer_visible", true)
    .order("created_at").limit(15).returns<{ name: string }[]>();
  return data?.map(r => r.name) ?? [];
}

export async function flyerPrizeBoard(round: Round) {
  const { data, error } = await serviceClient().from("event_pass_prizes")
    .select("id,name,flyer_visible").eq("round_id", round.id)
    .order("created_at").returns<{ id: string; name: string; flyer_visible: boolean }[]>();
  return error ? null : (data ?? []);
}

export async function flyerTallies(pool: Round[]): Promise<RoundTally[]> {
  const client = serviceClient();
  return Promise.all(pool.map(async round => {
    const { count, error } = await client.from("event_pass_tickets")
      .select("id", { count: "exact", head: true }).eq("round_id", round.id).eq("voided", false);
    if (error || count == null) throw new Error("event-pass tally unavailable");
    return { bucket: round.bucket, count };
  }));
}
