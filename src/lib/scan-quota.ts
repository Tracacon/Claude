import "server-only";
import { hasServiceKey, serviceClient } from "@/lib/service";

export async function claimScanFor(userId: string) {
  if (!hasServiceKey()) return { data: null, error: { message: "scan_unavailable", code: "P0001" } };
  return serviceClient().rpc("claim_card_scan_for", { p_user: userId });
}
