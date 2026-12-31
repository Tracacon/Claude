import "server-only";
import { isSupabaseConfigured } from "@/lib/env";
import type { BinderColor } from "@/lib/binder-shared";
import { createClient } from "@/lib/supabase/server";

/** Highlight im Profil: ein Binder als runder Kreis */
export type Highlight = {
  id: string;
  binder_id: string | null;
  target_id: string;
  kind: "binder" | "post" | "card" | "listing";
  post_photo: string | null;
  card_image: string | null;
  title: string;
  color: BinderColor;
  /** Eigenes Titelbild des Binders */
  cover_image: string | null;
  /** Sonst: Vorderseite der ersten Karte */
  card_photo: string | null;
  owner_id: string;
};

export async function getProfileHighlights(nickname: string): Promise<Highlight[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("profile_highlights_v2", { p_nickname: nickname });
  if (!error) return (data ?? []) as Highlight[];
  if(error.code!=="PGRST202" && error.code!=="42883"){ console.error("profile_highlights_v2",error.message); return []; }
  // Alte SQL-Version: bestehende Binder-Highlights während der Migration weiter anzeigen.
  const legacy = await supabase.rpc("profile_highlights", { p_nickname: nickname });
  if (legacy.error) console.error("profile_highlights", legacy.error.message);
  return ((legacy.data ?? []) as Highlight[]).map(h => ({ ...h, target_id: h.binder_id!, kind: "binder", post_photo: null, card_image: null }));
}

export type HighlightCandidate = {
  target_id: string;
  title: string;
  kind: "card" | "listing" | "post";
  photo_id: string | null;
  card_image: string | null;
};

export async function getMyHighlightCandidates(kind: HighlightCandidate["kind"], query: string): Promise<HighlightCandidate[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_highlight_candidates", { p_kind: kind, p_query: query });
  if (error) console.error("my_highlight_candidates", error.message);
  return (data ?? []) as HighlightCandidate[];
}
