"use server";

import { requireProfile } from "@/lib/auth";
import { mapDbError } from "@/lib/db-errors";
import { UUID_PATTERN } from "@/lib/marketplace";
import { pushNotify } from "@/lib/push";
import { createClient } from "@/lib/supabase/server";

/** Einer Karte ein Herz geben oder es wieder wegnehmen. */
export async function toggleCardLike(listingId: string, ownerId: string): Promise<{ liked: boolean; count: number } | { error: string }> {
  await requireProfile();
  if (!UUID_PATTERN.test(listingId)) return { error: "generic" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("toggle_listing_like", { p_listing: listingId });
  if (error) return { error: mapDbError(error) };
  const r = data as { liked: boolean; count: number };
  // Mitteilung aufs Handy der Besitzerin (dort liegt die neue Benachrichtigung)
  if (r.liked && UUID_PATTERN.test(ownerId)) pushNotify(ownerId);
  return { liked: Boolean(r.liked), count: Number(r.count) || 0 };
}

/** Einem ganzen Binder ein Herz geben oder es wieder wegnehmen. */
export async function toggleBinderLike(binderId: string, ownerId: string): Promise<{ liked: boolean; count: number } | { error: string }> {
  await requireProfile();
  if (!UUID_PATTERN.test(binderId)) return { error: "generic" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("toggle_binder_like", { p_binder: binderId });
  if (error) return { error: mapDbError(error) };
  const r = data as { liked: boolean; count: number };
  if (r.liked && UUID_PATTERN.test(ownerId)) pushNotify(ownerId);
  return { liked: Boolean(r.liked), count: Number(r.count) || 0 };
}
