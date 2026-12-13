import "server-only";
import { portalMode, portalProvider } from "./dealer-portal";
import { hasServiceKey, serviceClient } from "./service";
import { createClient } from "./supabase/server";
import type { Dealer } from "./event-details";

export type PortalEvent = { event_id: string; event: string; shop: Dealer | null; checked_at: string };

export async function dealerCodeAllowed(email: string) {
  if (portalMode() !== "active" || !hasServiceKey()) return false;
  try {
    const { data, error } = await serviceClient().rpc("dealer_portal_code_allowed", { p_email: email });
    return !error && data === true;
  } catch { return false; }
}

export async function portalOnboarding(user: {
  email?: string; email_confirmed_at?: string; app_metadata: { provider?: string };
} | null) {
  if (portalMode() !== "active" || !user?.email || !user.email_confirmed_at) return false;
  const provider = portalProvider();
  if (provider && provider === user.app_metadata.provider && provider !== "google") return true;
  return dealerCodeAllowed(user.email);
}

export async function enterPortal() {
  if (portalMode() !== "active") return false;
  try {
    const {data, error} = await (await createClient()).rpc("enter_dealer_portal");
    return !error && data === true;
  } catch { return false; }
}

export async function myPortal(): Promise<PortalEvent[] | null> {
  if (portalMode() !== "active") return [];
  try {
    const { data, error } = await (await createClient()).rpc("my_dealer_portal");
    return !error && Array.isArray(data) ? data as PortalEvent[] : null;
  } catch { return null; }
}
