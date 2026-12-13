import "server-only";
import type { Profile } from "@/lib/auth";
import { hasDasKHallPlan } from "@/lib/event-hall-plan";
import { getEvent, getEvents } from "@/lib/events";
import { getDealerOverview, getDealerShop, type DealerOverviewEvent } from "@/lib/profiles";
import { createClient } from "@/lib/supabase/server";

/** Beispiel-Stand in der Händler-Ansicht des Teams (Odoo-Kontakt eines Stands im Hallenplan) */
const DEMO_PARTNER = 260;

type Offer = NonNullable<DealerOverviewEvent["offer"]>;

/**
 * Händler-Ansicht fürs Team („Als Händler ansehen“): Beispiel-Messen aus den echten Terminen
 * (die nächsten zwei und die letzten zwei), dazu die selbst gespeicherten „Das bringe ich mit“-Einträge.
 * Nichts davon ist für andere sichtbar.
 */
async function demoOverview(profileId: string): Promise<DealerOverviewEvent[]> {
  const supabase = await createClient();
  const [upcoming, past, shop, offersRes] = await Promise.all([
    getEvents(false, 2),
    getEvents(true, 2),
    getDealerShop(profileId),
    supabase.rpc("my_dealer_offers"),
  ]);
  const offers = (offersRes.error ? {} : offersRes.data ?? {}) as Record<string, Offer>;
  const name = shop?.shop_name ?? "Dein Testshop";
  const details = await Promise.all(upcoming.map((e) => getEvent(e.id)));
  const rows = [...upcoming.map((e) => ({ e, upcoming: true })), ...past.map((e) => ({ e, upcoming: false }))];
  return rows
    .map(({ e, upcoming: up }) => {
      const d = details.find((x) => x?.id === e.id) ?? null;
      const website_url = d?.website_url ?? null;
      return {
        event_id: e.id, event: e.name, starts_at: e.starts_at, ends_at: e.ends_at, venue: e.venue, city: e.city,
        website_url, cover_url: e.cover_url ?? null, published: true, upcoming: up, name,
        odoo_partner_id: hasDasKHallPlan({ published: true, website_url }) ? DEMO_PARTNER : null,
        shop: null, offer: offers[e.id] ?? null, challenge: null,
      } satisfies DealerOverviewEvent;
    })
    .sort((a, b) => b.starts_at.localeCompare(a.starts_at));
}

/** Eigene Händler-Messen; in der Händler-Ansicht des Teams ersatzweise Beispiel-Messen. demo sagt, was es ist. */
export async function getMyDealerOverview(me: Pick<Profile, "id" | "view">): Promise<{ events: DealerOverviewEvent[]; demo: boolean }> {
  const real = await getDealerOverview(me.id);
  if (real.length > 0 || me.view !== "haendler") return { events: real, demo: false };
  return { events: await demoOverview(me.id), demo: true };
}
