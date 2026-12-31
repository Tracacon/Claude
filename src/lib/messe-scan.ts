import "server-only";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { hasServiceKey, serviceClient, serviceKey } from "@/lib/service";
import { MESSE_SCAN_COOKIE, issueMesseGrant, messeCodeHash, verifyMesseGrant } from "@/lib/messe-scan-token";

function enabled() { return hasServiceKey() && process.env.SCANNER_FUER_ALLE !== "0"; }
export async function messeGrant() {
  if (!enabled()) return null;
  const store = await cookies();
  return verifyMesseGrant(store.get(MESSE_SCAN_COOKIE)?.value, serviceKey());
}
export async function messeScanActive(): Promise<boolean> {
  const grant = await messeGrant();
  if (!grant) return false;
  const { data, error } = await serviceClient().rpc("messe_scan_active", { p_event: grant.event });
  return !error && data === true;
}
// QR code is exchanged for a signed, expiring HttpOnly browser grant. Database always checks the event window again.
export async function redeemMesseScan(code: string | null): Promise<string | null> {
  const hash = messeCodeHash(code);
  if (!enabled() || !hash) return null;
  const { data, error } = await serviceClient().rpc("messe_scan_access", { p_code_hash: hash });
  if (error || !data || typeof data.event_id !== "string") return null;
  const until = Date.parse(data.closes_at);
  if (!Number.isSafeInteger(until) || until <= Date.now() || until > Date.now() + 24 * 3600_000) return null;
  const old = await messeGrant();
  return issueMesseGrant(data.event_id, until, serviceKey(), old && old.event === data.event_id ? old.guest : undefined);
}
export async function messeScanLeft(): Promise<number | null> {
  const grant = await messeGrant();
  if (!grant) return null;
  const { data, error } = await serviceClient().rpc("messe_scan_left", { p_event: grant.event, p_guest: grant.guest });
  return !error && typeof data === "number" && Number.isInteger(data) && data >= 0 && data <= 50 ? data : null;
}
export type MesseClaim = { ok: true; left: number; reserveAI: (calls: 1 | 2) => Promise<boolean> } | { ok: false; error: "messe_scan_wait" | "messe_scan_busy" | "messe_scan_closed" | "messe_scan_full" | "messe_scan_guest_empty" };
export async function claimMesseScan(): Promise<MesseClaim> {
  const grant = await messeGrant();
  if (!grant) return { ok: false, error: "messe_scan_closed" };
  const db = serviceClient();
  const p = { p_event: grant.event, p_guest: grant.guest, p_attempt: randomUUID() };
  const { data, error } = await db.rpc("claim_messe_scan_with_left", p);
  if (error) return { ok:false, error: "messe_scan_busy" };
  if (data?.status !== "ok") return { ok:false, error: data?.status === "closed" ? "messe_scan_closed" : data?.status === "full" ? "messe_scan_full" : data?.status === "guest_empty" ? "messe_scan_guest_empty" : "messe_scan_wait" };
  if (typeof data.left !== "number" || !Number.isInteger(data.left) || data.left < 0 || data.left >= 50) return { ok: false, error: "messe_scan_busy" };
  return { ok: true, left: data.left, reserveAI: async (calls) => {
    const result = await db.rpc("claim_messe_scan_ai", { ...p, p_calls: calls });
    return !result.error && result.data === true;
  } };
}
