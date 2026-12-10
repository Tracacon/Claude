import "server-only";
import { createClient } from "@/lib/supabase/server";

export type CardLike = { count: number; liked: boolean };

/** Herzen für mehrere Karten auf einmal: Anzahl und ob ich selbst schon ein Herz gegeben habe */
export async function getCardLikes(ids: string[]): Promise<Record<string, CardLike>> {
  if (ids.length === 0) return {};
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("listing_like_state", { p_listings: ids.slice(0, 1000) });
  if (error) console.error("listing_like_state", error.message);
  const out: Record<string, CardLike> = {};
  for (const r of (data ?? []) as { listing_id: string; like_count: number; liked: boolean }[]) {
    out[r.listing_id] = { count: Number(r.like_count) || 0, liked: Boolean(r.liked) };
  }
  return out;
}

/** Herzen für mehrere Binder auf einmal */
export async function getBinderLikes(ids: string[]): Promise<Record<string, CardLike>> {
  if (ids.length === 0) return {};
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("binder_like_state", { p_binders: ids.slice(0, 200) });
  if (error) console.error("binder_like_state", error.message);
  const out: Record<string, CardLike> = {};
  for (const r of (data ?? []) as { binder_id: string; like_count: number; liked: boolean }[]) {
    out[r.binder_id] = { count: Number(r.like_count) || 0, liked: Boolean(r.liked) };
  }
  return out;
}
