import "server-only";
import { cache } from "react";
import { NextResponse, type NextRequest } from "next/server";
import { hasServiceKey, serviceClient } from "@/lib/service";
import { getMyProfile } from "@/lib/auth";
import { runStation } from "@/lib/stations";
import { STATION_CODE_PATTERN } from "@/lib/stations-shared";
import { EVENT_SLUG } from "./model";
import { browserHash, passConfigured, serverToken } from "./data";
import type { VisitReceipt, VisitResult } from "./physical-model";

export const configuredVisitEvent = cache(async () => {
  if (!hasServiceKey()) return null;
  const { data } = await serviceClient().from("event_pass_ops")
    .select("source_event_id").eq("event_slug", EVENT_SLUG).maybeSingle<{ source_event_id: string | null }>();
  return data?.source_event_id ?? null;
});

export const linkedVisitEvent = async () => passConfigured() ? configuredVisitEvent() : null;

const receipt = (value: unknown): VisitReceipt | null =>
  value && typeof value === "object" && (value as VisitReceipt).status === "ok" ? (value as VisitReceipt) : null;

/** Der Besucher bekommt nur den eigenen Beleg; der Besitz des Browser-Cookies wird serverseitig geprüft. */
export async function readPhysicalVisit() {
  if (!(await linkedVisitEvent())) return null;
  const [token, profile] = await Promise.all([serverToken(), getMyProfile()]);
  if (!token && !profile?.nickname) return null;
  const { data } = await serviceClient().rpc("event_pass_visit_state", {
    p_hash: token ? browserHash(token) : null, p_user: profile?.nickname ? profile.id : null,
  });
  return receipt(data);
}

export async function physicalScan(request: NextRequest, locale: string, kind: "station" | "checkin", code: string) {
  if (!(await linkedVisitEvent())) return null;
  const to = (path: string) => new NextResponse(null, { status: 303, headers: {
    Location: `/${locale}${path}`, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer",
  } });
  const token = await serverToken();
  if (!token) {
    // Nur ein gültiger Vor-Ort-Code braucht ein Messepass-Cookie.
    const { data: scope, error } = await serviceClient().rpc("event_pass_station_scan", {
      p_kind: kind, p_code: code, p_hash: null,
    });
    if (error || scope?.status === "unmanaged") return null;
    if (scope?.status === "invalid" || scope?.status === "closed") return to(`/messepass?scan=${scope.status}`);
    if (scope?.status !== "eligible") return null;
    // Erst ein Cookie im Browser verankern, dann schreiben. Ein Verbindungsabbruch kann so kein zweites Los erzeugen.
    if (request.nextUrl.searchParams.has("vorort")) return to("/messepass?scan=unavailable");
    await serverToken(true);
    return to(`/${kind === "station" ? "qr" : "checkin"}/${code}?vorort=1`);
  }
  const profile = await getMyProfile();
  const user = profile?.nickname ? profile.id : null;
  const { data, error } = await serviceClient().rpc("event_pass_station_scan", {
    p_kind: kind, p_code: code, p_hash: browserHash(token), p_user: user,
  });
  const result = data as VisitResult | null;
  if (result?.status === "unmanaged") return null;
  if (error || !result) return to("/messepass?scan=unavailable");
  if (result.status !== "ok") {
    const status = result.status === "invalid" || result.status === "closed" ? result.status : "unavailable";
    return to(`/messepass?scan=${status}`);
  }
  if (kind === "station" && user) {
    try {
      // Der Vor-Ort-Beleg und die Stationsbelohnung sind getrennt. Auch beim ersten
      // Besuch muss das Ergebnis der (bereits eingelösten) Station sichtbar sein.
      return to(await runStation(code));
    } catch { /* Besuch und Los bleiben gespeichert, auch wenn eine Belohnung nicht eingelöst werden konnte. */ }
  }
  return to("/messepass");
}

/** Nur der zuletzt neu eingelöste Stationsbeleg darf den normalen Messepass-Rückweg ersetzen. */
export function visitRewardDestination(reward: string | null, destination: string | null | undefined) {
  return reward && (!destination || destination === "/messepass" || destination === "/profil")
    ? reward : destination ?? null;
}

/** Der Gast kann sich später anmelden; die normalen Stationsregeln bleiben auch dann gültig.
 * Das Ergebnis einer neu eingelösten Station wird dem Login für den passenden Rückweg mitgegeben.
 */
export async function attachPhysicalVisit(user: string): Promise<string | null> {
  if (!(await linkedVisitEvent())) return null;
  const token = await serverToken();
  if (!token) return null;
  const { data, error } = await serviceClient().rpc("event_pass_attach_visit", { p_hash: browserHash(token), p_user: user });
  if (error || data?.status !== "ok") return null;
  const codes: unknown[] = Array.isArray(data.station_codes) ? data.station_codes : [];
  let reward: string | null = null;
  for (const code of new Set(codes.slice(0, 10))) {
    if (typeof code !== "string" || !STATION_CODE_PATTERN.test(code)) continue;
    try {
      const result = await runStation(code);
      // Ein bereits eingesammelter oder geschlossener Beleg soll den nächsten Login
      // nicht wieder auf eine Stationsseite umleiten.
      if (result === `/stationen/${code}?neu=1`) reward = result;
    } catch { /* Nicht zulässige Belohnungen werden nicht erzwungen. */ }
  }
  return reward;
}

export async function physicalTicketStatus(ticketId?: string | null) {
  if (!ticketId) return null;
  const { data } = await serviceClient().from("event_pass_draws")
    .select("status").eq("ticket_id", ticketId).maybeSingle<{ status: "called" | "claimed" | "absent" }>();
  return data?.status ?? null;
}
