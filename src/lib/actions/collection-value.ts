"use server";

import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { mapDbError } from "@/lib/db-errors";
import { parseEuroToCents } from "@/lib/marketplace";
import { createClient } from "@/lib/supabase/server";

export type CollectionValueActionState = { ok?: boolean; error?: string };

/** Privatsphäre-Schalter: Gesamtwert der Sammlung auf dem eigenen Profil zeigen (Standard: aus). */
export async function updateCollectionValueVisibility(
  _prev: CollectionValueActionState,
  formData: FormData,
): Promise<CollectionValueActionState> {
  await requireProfile();
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_collection_value_visibility", {
    p_show: formData.get("show_collection_value") === "on",
  });
  if (error) return { error: mapDbError(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Optionaler eigener Schätzwert pro Stück für Sonderfälle (PSA/Grading, One Piece, Ausreißer). Leer löscht den Wert. */
export async function updateListingEstimatedValue(
  _prev: CollectionValueActionState,
  formData: FormData,
): Promise<CollectionValueActionState> {
  await requireProfile();
  const listingId = String(formData.get("listing_id") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(listingId)) return { error: "not_found" };

  const raw = String(formData.get("estimated_value") ?? "");
  const cents = parseEuroToCents(raw);
  if (cents !== null && (Number.isNaN(cents) || cents < 1 || cents > 10_000_000)) {
    return { error: "invalid_price" };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_listing_estimated_value", {
    p_listing_id: listingId,
    p_estimated_value_cents: cents,
  });
  if (error) return { error: mapDbError(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}
