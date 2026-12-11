import "server-only";
import { canUseScanner, type Profile } from "@/lib/auth";

/** Der Messepass bleibt unabhängig von Scanner, Mitgliedschaft und Scan-Guthaben verfügbar. */
export function showEventPriceCheck(profile: Pick<Profile, "role" | "nickname"> | null) {
  return Boolean(profile?.nickname && canUseScanner(profile));
}
