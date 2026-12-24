import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { networkKey } from "@/lib/network-key";
import { hasServiceKey, serviceClient, serviceKey } from "@/lib/service";

/**
 * Gratis-Scans im Preis-Check ohne Konto (Migration 20261224090000_gratis_scans_gaeste.sql).
 * Der Browser behält nur eine zufällige Kennung, die Datenbank nur deren Prüfwert.
 */
const COOKIE = "tc_gast_scan";
const MAX_AGE = 180 * 24 * 3600;

const hashOf = (token: string) => createHash("sha256").update(`gast-scan:${token}`).digest("hex");

function enabled() {
  return hasServiceKey() && process.env.SCANNER_FUER_ALLE !== "0";
}

async function readToken() {
  const token = (await cookies()).get(COOKIE)?.value;
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

/** Täglich wechselnder Prüfwert des Internetanschlusses, nur für die Tagesgrenze. Die Adresse selbst wird nicht gespeichert. */
async function networkHash() {
  const ip = (await headers()).get("cf-connecting-ip");
  if (!ip) return null;
  return createHmac("sha256", serviceKey()).update(`${new Date().toISOString().slice(0, 10)}:${networkKey(ip)}`).digest("hex");
}

/** Noch freie Gratis-Scans; null = Testen ohne Konto ist nicht verfügbar (dann wie bisher: erst anmelden) */
export async function guestScansLeft(): Promise<number | null> {
  if (!enabled()) return null;
  const token = await readToken();
  const { data, error } = await serviceClient().rpc("guest_scans_left", { p_guest: token ? hashOf(token) : null });
  return error || typeof data !== "number" ? null : data;
}

export type GuestClaim = { left: number; refund: () => Promise<number | null> } | { error: "guest_scan_empty" | "guest_scan_busy" | "not_authenticated" };

/** Einen Gratis-Scan zählen (nur in einer Server-Aktion: legt beim ersten Mal die Kennung an) */
export async function claimGuestScan(): Promise<GuestClaim> {
  if (!enabled()) return { error: "not_authenticated" };
  let token = await readToken();
  if (!token) {
    token = randomBytes(32).toString("base64url");
    (await cookies()).set(COOKIE, token, {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: MAX_AGE,
    });
  }
  const guest = hashOf(token);
  const db = serviceClient();
  const { data, error } = await db.rpc("claim_guest_scan", { p_guest: guest, p_network: await networkHash() });
  if (error || typeof data !== "number") {
    if (error?.message.includes("guest_scan_empty")) return { error: "guest_scan_empty" };
    if (error?.message.includes("guest_scan_busy")) return { error: "guest_scan_busy" };
    return { error: "not_authenticated" };
  }
  return {
    left: data,
    refund: async () => {
      const r = await db.rpc("refund_guest_scan", { p_guest: guest });
      return r.error || typeof r.data !== "number" ? null : r.data;
    },
  };
}

/** Hat dieser Browser schon einen Gratis-Scan gemacht? (Preise gibt es ohne Konto nur dann) */
export async function isScanGuest() {
  return enabled() && (await readToken()) !== null;
}
