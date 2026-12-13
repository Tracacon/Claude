import "server-only";
import { cache } from "react";
import { isSupabaseConfigured } from "@/lib/env";
import type { Dealer } from "@/lib/event-details";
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

export type DealerOverviewEvent = {
  event_id: string;
  event: string;
  starts_at: string;
  ends_at: string;
  venue: string | null;
  city: string | null;
  website_url: string | null;
  /** Titelbild des Termins (ab SQL 20261214120000) */
  cover_url?: string | null;
  /** „Das bringe ich mit“: vom Händler für diese Messe festgelegt */
  offer?: { tcgs: string[]; products: string[]; note: string | null } | null;
  published: boolean;
  /** Messe noch nicht vorbei (beim Laden berechnet) */
  upcoming: boolean;
  /** Name der Tischbuchung (Shop-Name) */
  name: string;
  odoo_partner_id: number | null;
  /** Öffentliches Händlerprofil von tracacon.de (nur mit Zustimmung) */
  shop: Dealer | null;
  /** Händler-Challenge: öffentlich nur freigegeben, Status und Abzeichen-Zahl nur für den Händler selbst */
  challenge: { status: "pending" | "approved" | "rejected"; stand_nr: number; display_name: string; avatar: string; claims: number | null } | null;
};

/** Alles für den Reiter „Händler“: Messen mit Stand, Shop-Angaben und Challenge, neueste zuerst. Fehler → leer. */
export async function getDealerOverview(profileId: string): Promise<DealerOverviewEvent[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("profile_dealer_overview", { p_id: profileId });
  if (error) {
    // Noch ohne SQL 20261214090000_haendlerprofil.sql: wenigstens die Messen aus der bisherigen Abfrage zeigen
    console.error("profile_dealer_overview", error.message);
    const now = Date.now();
    return (await getProfileDealerEvents(profileId)).map((d) => ({
      event_id: d.event_id, event: d.event, starts_at: d.starts_at, ends_at: d.starts_at, venue: null, city: null,
      website_url: null, published: true, upcoming: new Date(d.starts_at).getTime() + 86_400_000 > now,
      name: d.name, odoo_partner_id: null, shop: null, challenge: null,
    }));
  }
  const now = Date.now();
  return ((data ?? []) as Omit<DealerOverviewEvent, "upcoming">[]).map((ev) => ({ ...ev, upcoming: new Date(ev.ends_at).getTime() > now }));
}

/** Vom Händler selbst gepflegte Shop-Angaben (Logo, Name, Beschreibung, Link, Sortiment) */
export type DealerShop = {
  shop_name: string;
  about: string | null;
  link_url: string | null;
  /** Pfad im Speicher „haendler-logos“ */
  logo: string | null;
  tcgs: string[];
  products: string[];
};

/** Shop-Angaben eines Händlers; null, solange nichts gespeichert ist (oder die SQL-Datei noch fehlt) */
export async function getDealerShop(profileId: string): Promise<DealerShop | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("profile_dealer_shop", { p_id: profileId });
  if (error) return null;
  return (data as DealerShop | null) ?? null;
}

export type DealerBilling = { name: string; street: string; zip: string; city: string; country: string; phone: string; vat: string };

/** Eigene Rechnungsangaben fürs Formular (nur für den Händler selbst); leer, solange nichts gespeichert ist */
export async function getMyDealerBilling(): Promise<DealerBilling> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("dealer_profile_billing");
  const r = error ? null : (data as Partial<Record<keyof DealerBilling, string | null>> | null);
  return { name: r?.name ?? "", street: r?.street ?? "", zip: r?.zip ?? "", city: r?.city ?? "", country: r?.country ?? "Deutschland", phone: r?.phone ?? "", vat: r?.vat ?? "" };
}

/** Eigener Ort und Shop-Adresse fürs Formular; leer, solange nichts gespeichert ist (oder die SQL-Datei noch fehlt) */
export async function getMyDealerPlace(): Promise<{ city: string; address: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("dealer_profile_place");
  const row = error ? null : (data as { city: string | null; shop_address: string | null } | null);
  return { city: row?.city ?? "", address: row?.shop_address ?? "" };
}
