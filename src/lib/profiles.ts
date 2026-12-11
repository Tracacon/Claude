import "server-only";
import { cache } from "react";
import { isSupabaseConfigured } from "@/lib/env";
import type { CollectionItem, ListingSummary } from "@/lib/marketplace";
import type { FollowListItem, PublicProfile } from "@/lib/social";
import { createClient } from "@/lib/supabase/server";
import { NICKNAME_PATTERN } from "@/lib/validation";

/** Profilansicht über get_profile (prüft Privatsphäre in der Datenbank). */
export const getPublicProfile = cache(async (nickname: string): Promise<PublicProfile | null> => {
  if (!NICKNAME_PATTERN.test(nickname) || !isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_profile", { p_nickname: nickname });
  if (error) console.error("get_profile", error.message);
  return (data as PublicProfile | null) ?? null;
});

export async function getProfileListings(nickname: string): Promise<ListingSummary[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("profile_listings", { p_nickname: nickname, p_limit: 120, p_offset: 0 });
  return (data ?? []) as ListingSummary[];
}

/** Sammlung eines Profils: nur Sammlung plus alles, was im Marktplatz steht */
export async function getProfileCollection(nickname: string): Promise<CollectionItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("profile_collection", { p_nickname: nickname, p_limit: 300, p_offset: 0 });
  if (error) console.error("profile_collection", error.message);
  return (data ?? []) as CollectionItem[];
}

export async function getFollowList(nickname: string, kind: "followers" | "following"): Promise<FollowListItem[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("list_follows", { p_nickname: nickname, p_kind: kind });
  return (data ?? []) as FollowListItem[];
}

export type VisitedEvent = { id: string; name: string; starts_at: string; city: string | null };

export async function getProfileEvents(nickname: string): Promise<VisitedEvent[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("profile_events", { p_nickname: nickname });
  return (data ?? []) as VisitedEvent[];
}

export type DealerEvent = { event_id: string; event: string; starts_at: string; name: string; odoo_partner_id?: number | null };

/** Messen, auf denen jemand als Händler ausstellt (Tischbuchung in Odoo oder Einladung des Teams), neueste zuerst */
export async function getProfileDealerEvents(profileId: string): Promise<DealerEvent[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("profile_dealer_events", { p_id: profileId });
  if (error) return [];
  return (data ?? []) as DealerEvent[];
}
