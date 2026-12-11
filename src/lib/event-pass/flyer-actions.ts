"use server";

import { revalidatePath } from "next/cache";
import { getMyProfile } from "@/lib/auth";
import { hasServiceKey, serviceClient } from "@/lib/service";
import { browserHash, myTicket, passPublic, rounds, serverToken } from "./data";
import { pickFlyerRound, type FlyerResult } from "./flyer-model";
import { canTestPass, isUuid, testEventSlug, ticketNumber, type Round } from "./model";

async function allowed(probe?: string) {
  return probe === undefined ? passPublic() : Boolean(testEventSlug(probe) && hasServiceKey() && canTestPass(await getMyProfile()));
}

/** Nur Cookie anlegen. Ein GET, Vorschau oder QR-Scan erzeugt ausdrücklich kein Los. */
export async function prepareFlyer(probe?: string) {
  return Boolean(await allowed(probe) && await serverToken(true, probe !== undefined));
}

async function savedReceipt(pool: Round[], probe?: string): Promise<FlyerResult | null> {
  const saved = await myTicket(probe);
  const ownRound = pool.find(r => r.id === saved?.round_id);
  if (!saved || !ownRound) return null;
  return { status: "saved", number: ticketNumber(ownRound.bucket, saved.number), bucket: ownRound.bucket, startsAt: ownRound.starts_at };
}

export async function registerFlyer(probe?: string): Promise<FlyerResult> {
  if (!(await allowed(probe))) return { status: "unavailable" };
  const token = await serverToken(false, probe !== undefined);
  if (!token) return { status: "unavailable" };
  try {
    const pool = await rounds({ probe, reportFailure: true });
    const saved = await savedReceipt(pool, probe);
    if (saved) return saved;
    const { open } = pickFlyerRound(pool);
    if (!open) return { status: "closed" };
    const { data } = await serviceClient().rpc(probe === undefined ? "event_pass_register_live" : "event_pass_register", { p_round: open.id, p_hash: browserHash(token) });
    // Bei verloren gegangener Antwort kann die Anmeldung bereits gespeichert sein.
    return (await savedReceipt(pool, probe)) ?? { status: data === "closed" ? "closed" : "unavailable" };
  } catch {
    return { status: "unavailable" };
  }
}

export async function toggleFlyerPrize(_: string, form: FormData) {
  if (!hasServiceKey() || !canTestPass(await getMyProfile())) return "unavailable";
  const round = form.get("round");
  const prize = form.get("prize");
  const flag = form.get("publish");
  if (typeof round !== "string" || typeof prize !== "string" || !isUuid(round) || !isUuid(prize) ||
      (flag !== "yes" && flag !== "no") || !(await rounds({ staff: true })).some(r => r.id === round)) return "unavailable";
  const { error, data } = await serviceClient().from("event_pass_prizes").update({ flyer_visible: flag === "yes" })
    .eq("round_id", round).eq("id", prize).select("id").maybeSingle();
  if (error || !data) return "unavailable";
  revalidatePath("/[locale]/team/messepass", "page");
  revalidatePath("/[locale]/messepass", "page");
  return "ok";
}
