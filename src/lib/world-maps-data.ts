import "server-only";
import { cache } from "react";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { buildWorldMaps, WORLD_MAPS, worldEnabled, type WorldEvent } from "./world-maps";

/** Nur öffentliche Event-Metadaten, keine Redaktion, Händler- oder Nutzerinformationen. */
export const getWorldMaps = cache(async () => {
  if (!worldEnabled(process.env.RUNDGANG_TEST) || !isSupabaseConfigured()) return [];
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from("events")
      .select("id,odoo_id,name,starts_at,ends_at,timezone,website_url,published")
      .eq("published", true).in("odoo_id", WORLD_MAPS.map(map => map.odooId));
    if (error || !data) return [];
    return buildWorldMaps(data as WorldEvent[], Date.now());
  } catch {
    // Die neue Karte darf den bestehenden Feed oder Termine nicht blockieren.
    return [];
  }
});
