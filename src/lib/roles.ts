import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Rollen, die man sich bei der Anmeldung wünschen kann */
export const WISHED_ROLES = ["visitor", "dealer", "sponsor", "creator"] as const;
export type WishedRole = (typeof WISHED_ROLES)[number];
/** Rollen, die als Abzeichen im Profil erscheinen */
export const BADGE_ROLES = ["sponsor", "creator"] as const;

export type RoleRequest = { role: WishedRole; status: "pending" | "approved" | "rejected" };

/** Eigene Rollenwahl: null = noch nichts gewählt, undefined = Datenbank-Erweiterung fehlt noch */
export async function getMyRoleRequest(): Promise<RoleRequest | null | undefined> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_role_request");
  if (error) return undefined;
  const r = data as RoleRequest | null;
  return r && (WISHED_ROLES as readonly string[]).includes(r.role) ? r : null;
}
