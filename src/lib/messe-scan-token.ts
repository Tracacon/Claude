import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const MESSE_SCAN_COOKIE = "tc_messe_scan";
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const SESSION = /^[a-f0-9]{64}$/;
const CODE = /^[A-Za-z0-9_-]{32}$/;
export type MesseScanGrant = { event: string; guest: string; until: number };
export function messeCodeHash(code: string | null) {
  return code && CODE.test(code) ? createHash("sha256").update(code).digest("hex") : null;
}
function signature(value: string, key: string) {
  return createHmac("sha256", key).update(`messe-scan:v1:${value}`).digest("hex");
}
export function issueMesseGrant(event: string, until: number, key: string, guest = randomBytes(32).toString("hex")) {
  const value = `${event}.${guest}.${until}`;
  return `${value}.${signature(value, key)}`;
}
export function verifyMesseGrant(token: string | undefined, key: string, now = Date.now()): MesseScanGrant | null {
  if (!key || !token || token.length > 200) return null;
  const [event, guest, rawUntil, sig, ...rest] = token.split(".");
  const until = Number(rawUntil);
  if (rest.length || !UUID.test(event ?? "") || !SESSION.test(guest ?? "") || !/^\d{13}$/.test(rawUntil ?? "") || !SESSION.test(sig ?? "") || !Number.isSafeInteger(until) || until <= now || until > now + 24 * 3600_000) return null;
  const expected = signature(`${event}.${guest}.${rawUntil}`, key);
  if (!timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(sig, "hex"))) return null;
  return { event, guest, until };
}
