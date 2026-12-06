import "server-only";
import { isSupabaseConfigured } from "@/lib/env";
import type { Kind, Offer, Tcg } from "@/lib/marketplace";
import { createClient } from "@/lib/supabase/server";

/** Höchstzahl der Suchaufträge pro Person (wie in der Datenbank, create_saved_search) */
export const MAX_SAVED_SEARCHES = 10;

export type SavedSearch = {
  id: string;
  query: string;
  tcg: Tcg | null;
  kind: Kind | null;
  offer: Offer | null;
  max_cents: number | null;
  created_at: string;
  match_count: number;
};

export async function getMySavedSearches(): Promise<SavedSearch[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_saved_searches");
  if (error) console.error("my_saved_searches", error.message);
  return ((data ?? []) as SavedSearch[]).map((s) => ({ ...s, match_count: Number(s.match_count) }));
}

/** Gleiche Suche wie im Marktplatz? (Groß- und Kleinschreibung egal) */
export function sameSearch(
  s: Pick<SavedSearch, "query" | "tcg" | "kind" | "offer" | "max_cents">,
  q: { query: string; tcg: string | null; kind: string | null; offer: string | null; max_cents: number | null },
) {
  return (
    s.query.trim().toLowerCase() === q.query.trim().toLowerCase() &&
    s.tcg === q.tcg && s.kind === q.kind && s.offer === q.offer && s.max_cents === q.max_cents
  );
}

/** Adresse der Marktplatz-Suche zu einem Suchauftrag */
export function searchQuery(s: Pick<SavedSearch, "query" | "tcg" | "kind" | "offer" | "max_cents">) {
  return {
    q: s.query,
    ...(s.tcg ? { spiel: s.tcg } : {}),
    ...(s.kind ? { art: s.kind } : {}),
    ...(s.offer ? { angebot: s.offer } : {}),
    ...(s.max_cents !== null ? { preis_max: (s.max_cents / 100).toFixed(2).replace(".", ",").replace(/,00$/, "") } : {}),
  };
}
