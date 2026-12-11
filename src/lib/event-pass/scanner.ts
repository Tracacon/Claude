import "server-only";
import { canUseScanner, type Profile } from "@/lib/auth";

/** Keep the guest pass available regardless of scanner, membership or credits. */
export function showEventPriceCheck(profile: Pick<Profile, "role" | "nickname"> | null) {
  return Boolean(profile?.nickname && canUseScanner(profile));
}
