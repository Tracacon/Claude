import "server-only";
import { cache } from "react";
import { hasServiceKey, serviceClient } from "@/lib/service";
import { EVENT_SLUG, type Bucket, type Round } from "./model";
import { berlinFields, regieFields, type RegieForm } from "./regie-model";

export const readRegie = cache(async (reportFailure = false) => {
  if (!hasServiceKey()) return null;
  const { data, error } = await serviceClient().from("event_pass_ops").select("live").eq("event_slug", EVENT_SLUG).maybeSingle<{ live: boolean }>();
  if (reportFailure && error) throw new Error("event-pass stage control unavailable");
  return data ?? null;
});

export function currentRegieForm(pool: Round[]): RegieForm | null {
  const find = (bucket: Bucket) => pool.find(r => r.bucket === bucket);
  const fields = ["opens_at", "cutoff_at", "starts_at", "ends_at"] as const;
  const all = regieFields.map((key, index) => {
    const round = find(index < 4 ? "early" : "late");
    return [key, round ? berlinFields(new Date(round[fields[index % 4]])) : null] as const;
  });
  const date = all.find(([,value]) => value)?.[1]?.date ?? "";
  if (all.some(([,value]) => value && value.date !== date)) return null;
  return { date, ...Object.fromEntries(all.map(([key,value]) => [key, value?.time ?? ""])) } as RegieForm;
}
