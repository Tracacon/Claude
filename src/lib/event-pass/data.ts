import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { hasServiceKey, serviceClient } from "@/lib/service";
import { EVENT_SLUG, drawOpen, isGuestToken, normalizeCode, PASS_COOKIE, TEST_PASS_COOKIE, testEventSlug, ticketNumber } from "./model";
import type { Bucket, Draw, Prize, PublicDraw, Round, Ticket } from "./model";

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
export function passConfigured() {
  const valid = (code: string) => /^[A-Z0-9]{6,20}$/.test(code);
  const a = normalizeCode(process.env.EVENT_PASS_EARLY_CODE ?? "");
  const b = normalizeCode(process.env.EVENT_PASS_LATE_CODE ?? "");
  return process.env.EVENT_PASS_ENABLED === "true" && hasServiceKey() && valid(a) && valid(b) && a !== b;
}
export function validOnSiteCode(bucket: Bucket, raw: string) {
  const actual = bucket === "early" ? process.env.EVENT_PASS_EARLY_CODE : process.env.EVENT_PASS_LATE_CODE;
  return passConfigured() && Boolean(actual) && timingSafeEqual(
    Buffer.from(hash(normalizeCode(raw)), "hex"),
    Buffer.from(hash(normalizeCode(actual ?? "")), "hex"),
  );
}
export async function serverToken(create = false, rehearsal = false) {
  const jar = await cookies();
  const cookie = rehearsal ? TEST_PASS_COOKIE : PASS_COOKIE;
  const old = jar.get(cookie)?.value;
  if (isGuestToken(old)) return old;
  if (!create) return null;
  const token = randomBytes(32).toString("base64url");
  jar.set(cookie, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 2 * 24 * 3600,
  });
  return token;
}
export const browserHash = (token: string) => hash(`event-pass:${token}`);
/** Feste, nicht mit Browser-Cookies verknüpfte Identitäten einer Schnellprobe. */
export function demoGuestHashes(probe: string) {
  return Array.from({ length: 4 }, (_, i) => hash(`event-pass-rehearsal:${probe}:${i}`));
}

export const claimCode = (hashValue: string, drawId: string) => hash(`event-pass-claim:${drawId}:${hashValue}`).slice(0, 8).toUpperCase();

export async function rounds({ reportFailure = false, probe }: { reportFailure?: boolean; probe?: string } = {}) {
  const slug = probe === undefined ? EVENT_SLUG : testEventSlug(probe);
  if (!slug || (probe === undefined ? !passConfigured() : !hasServiceKey())) return [];
  const { data, error } = await serviceClient().from("event_pass_rounds")
    .select("id,bucket,opens_at,cutoff_at,starts_at,ends_at,revision")
    .eq("event_slug", slug).order("starts_at").returns<Round[]>();
  if (reportFailure && error) throw new Error("event-pass rounds unavailable");
  if (probe !== undefined) return data ?? [];
  if (!data || data.length !== 2) return [];
  const [early, late] = data;
  if (early.bucket !== "early" || late.bucket !== "late" ||
    Date.parse(early.cutoff_at) > Date.parse(late.opens_at) ||
    Date.parse(early.ends_at) > Date.parse(late.starts_at)) return [];
  return data;
}
export async function myTicket(probe?: string) {
  const slug = probe === undefined ? EVENT_SLUG : testEventSlug(probe);
  if (!slug || (probe === undefined ? !passConfigured() : !hasServiceKey())) return null;
  const token = await serverToken(false, probe !== undefined);
  if (!token) return null;
  const { data } = await serviceClient().from("event_pass_tickets")
    .select("id,round_id,number").eq("event_slug", slug).eq("browser_hash", browserHash(token)).maybeSingle<Ticket>();
  if (!data) return null;
  const { data: draw } = await serviceClient().from("event_pass_draws")
    .select("id,status").eq("round_id", data.round_id).eq("ticket_id", data.id)
    .maybeSingle<Pick<Draw, "id" | "status">>();
  return { ...data, status: draw?.status ?? null,
    pickup: draw?.status === "called" ? claimCode(browserHash(token), draw.id) : null };
}
export async function roundBoard(roundId: string) {
  const db = serviceClient();
  const [inventory, history] = await Promise.all([
    db.from("event_pass_prizes").select("id,round_id,name").eq("round_id", roundId).order("created_at").returns<Prize[]>(),
    db.from("event_pass_draws").select("id,round_id,prize_id,ticket_id,status").eq("round_id", roundId).order("created_at", { ascending: false }).returns<Draw[]>(),
  ]);
  if (inventory.error || history.error) throw new Error("event-pass team board unavailable");
  const draws = history.data ?? [];
  const active = draws.find(d => d.status === "called");
  const info = active ? await drawTicket(active) : null;
  return { prizes: inventory.data ?? [], draws, active, info };
}
async function drawTicket(draw: Draw, reportFailure = false) {
  const { data, error } = await serviceClient().from("event_pass_tickets")
    .select("number,browser_hash").eq("round_id", draw.round_id).eq("id", draw.ticket_id)
    .maybeSingle<{ number: number; browser_hash: string }>();
  if (reportFailure && error) throw new Error("event-pass stage ticket unavailable");
  return data;
}
export async function verifyClaim(drawId: string, roundId: string, code: string) {
  const { data } = await serviceClient().from("event_pass_draws")
    .select("id,round_id,ticket_id").eq("id", drawId).eq("round_id", roundId).eq("status", "called")
    .maybeSingle<Draw>();
  if (!data) return false;
  const ticket = await drawTicket(data);
  return Boolean(ticket && claimCode(ticket.browser_hash, data.id) === normalizeCode(code));
}
export async function publicDraw(probe?: string): Promise<PublicDraw | null> {
  const round = (await rounds({ reportFailure: true, probe })).find(r => drawOpen(r));
  if (!round) return null;
  const db = serviceClient();
  const { data: draw, error } = await db.from("event_pass_draws")
    .select("id,round_id,prize_id,ticket_id,status").eq("round_id", round.id).eq("status", "called").maybeSingle<Draw>();
  if (error) throw new Error("event-pass draw unavailable");
  if (!draw) return null;
  const [ticket, prize] = await Promise.all([
    drawTicket(draw, true),
    db.from("event_pass_prizes").select("name").eq("round_id", round.id).eq("id", draw.prize_id).maybeSingle<{ name: string }>(),
  ]);
  if (!ticket || !prize.data || prize.error) throw new Error("event-pass stage result unavailable");
  return { id: draw.id, number: ticketNumber(round.bucket, ticket.number), prize: prize.data.name };
}
