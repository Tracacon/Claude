"use server";

import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { mapDbError } from "@/lib/db-errors";
import { KINDS, OFFERS, TCGS, UUID_PATTERN, parseEuroToCents } from "@/lib/marketplace";
import { createClient } from "@/lib/supabase/server";

export type SavedSearchState = { ok?: boolean; error?: string };

const pick = (list: readonly string[], v: FormDataEntryValue | null) =>
  typeof v === "string" && list.includes(v) ? v : null;

/** Suchauftrag aus der aktuellen Marktplatz-Suche anlegen */
export async function saveSearch(_prev: SavedSearchState, formData: FormData): Promise<SavedSearchState> {
  await requireProfile();
  const query = String(formData.get("q") ?? "").trim().slice(0, 100);
  if (query.length < 2) return { error: "search_query_invalid" };
  const max = parseEuroToCents(String(formData.get("preis_max") ?? ""));

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_saved_search", {
    p_query: query,
    p_tcg: pick(TCGS, formData.get("spiel")),
    p_kind: pick(KINDS, formData.get("art")),
    p_offer: pick(OFFERS, formData.get("angebot")),
    p_max_cents: max !== null && !Number.isNaN(max) && max <= 10_000_000 ? max : null,
  });
  if (error) return { error: mapDbError(error) };
  revalidatePath("/[locale]/marktplatz", "page");
  revalidatePath("/[locale]/suchauftraege", "page");
  return { ok: true };
}

export async function deleteSavedSearch(_prev: SavedSearchState, formData: FormData): Promise<SavedSearchState> {
  await requireProfile();
  const id = String(formData.get("id") ?? "");
  if (!UUID_PATTERN.test(id)) return { error: "generic" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_saved_search", { p_id: id });
  if (error) return { error: mapDbError(error) };
  revalidatePath("/[locale]/suchauftraege", "page");
  revalidatePath("/[locale]/marktplatz", "page");
  return { ok: true };
}
