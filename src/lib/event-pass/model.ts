export const EVENT_SLUG = "das-k";
export const WALKTHROUGH_URL = "https://tracacon-mission-im-das-k.tracacon-7458.chatgpt.site";
export const PASS_COOKIE = "tc_event_pass";
export type Bucket = "early" | "late";
export type Round = {
  id: string;
  bucket: Bucket;
  opens_at: string;
  cutoff_at: string;
  starts_at: string;
  ends_at: string;
  revision: number;
};
export type Ticket = { id: string; round_id: string; number: number };
export type Prize = { id: string; round_id: string; name: string };
export type Draw = {
  id: string;
  round_id: string;
  prize_id: string;
  ticket_id: string;
  status: "called" | "claimed" | "absent";
};
export type PublicDraw = { id: string; number: string; prize: string };

export function ticketNumber(bucket: Bucket, number: number): string {
  return `${bucket === "early" ? "A" : "L"}-${String(number).padStart(4, "0")}`;
}
export function normalizeCode(code: string) {
  return code.trim().toUpperCase();
}
export const isGuestToken = (token?: string): token is string =>
  typeof token === "string" && /^[a-zA-Z0-9_-]{43}$/.test(token);
export const isUuid = (id: string) => /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id);

export function registerOpen(round: Round, now = Date.now()) {
  return now >= Date.parse(round.opens_at) && now < Date.parse(round.cutoff_at);
}
export function drawOpen(round: Round, now = Date.now()) {
  return now >= Date.parse(round.starts_at) && now < Date.parse(round.ends_at);
}

export const TEST_PASS_PATH = "/team/messepass-test";
export const TEST_PASS_COOKIE = "tc_event_pass_probe";
export const TEST_PASS_CODE = "PROBE01";

export function testEventSlug(id: string) {
  return typeof id === "string" && isUuid(id) ? `das-k-test-${id.toLowerCase()}` : null;
}

export function canTestPass(profile?: { role: string; nickname: string | null } | null) {
  return Boolean(profile?.nickname && (profile.role === "team" || profile.role === "admin"));
}
