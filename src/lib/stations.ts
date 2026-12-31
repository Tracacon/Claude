import "server-only";
import { pausedDealerChallengeStation } from "@/lib/dealer-challenge-data";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { resolveReturnTarget, STATION_CODE_PATTERN, stationError } from "@/lib/stations-shared";

/** Merkt sich eine gescannte Messe-Station, die nach Anmeldung oder Registrierung eingelöst wird. */
export const PENDING_STATION_COOKIE = "tc_station";
/** Merkt sich, wohin es nach Anmeldung oder Registrierung gehen soll (Schlüssel aus RETURN_TARGETS). */
export const RETURN_COOKIE = "tc_weiter";

export const pendingCookie = (secure: boolean) => ({
  httpOnly: true,
  secure,
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 6,
});

/** Station einlösen und das Ziel (ohne Sprachpräfix) zurückgeben. */
export async function runStation(code: string): Promise<string> {
  if (await pausedDealerChallengeStation(code)) return "/stationen?fehler=station_closed";
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("claim_event_station", { p_code: code });
  if (error || !data) return `/stationen?fehler=${stationError(error?.message)}`;
  return `/stationen/${code}${(data as { new: boolean }).new ? "?neu=1" : ""}`;
}

/** Nach Anmeldung/Begrüßung: gemerkte Station einlösen oder gemerktes Ziel öffnen. Nur in Server-Aktionen. */
export async function takePendingStationOrReturn(): Promise<string | null> {
  const store = await cookies();
  const station = store.get(PENDING_STATION_COOKIE)?.value ?? "";
  const back = store.get(RETURN_COOKIE)?.value ?? "";
  if (station) store.delete(PENDING_STATION_COOKIE);
  if (back) store.delete(RETURN_COOKIE);
  if (STATION_CODE_PATTERN.test(station)) return runStation(station);
  return resolveReturnTarget(back);
}
