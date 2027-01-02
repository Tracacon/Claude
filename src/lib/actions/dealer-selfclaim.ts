"use server";

import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { portalMode } from "@/lib/dealer-portal";
import { createClient } from "@/lib/supabase/server";

export type ClaimState = { status?: "ok" | "not_eligible" | "error" };
export async function claimNycsBooking(_previous: ClaimState, _form: FormData): Promise<ClaimState> {
  // The form payload is deliberately ignored; the database uses auth.uid().
  void _previous; void _form;
  const me = await requireProfile();
  if (me.role !== "member" || portalMode() !== "off" || process.env.TRACACON_NYCS_SELFCLAIM !== "true")
    return { status:"not_eligible" };
  try {
    const { data,error } = await (await createClient()).rpc("claim_nycs_dealer_booking");
    if (error) return {status:"error"};
    if (data!=="ok" && data!=="already") return {status:"not_eligible"};
    revalidatePath("/[locale]/haendler","page");
    revalidatePath("/[locale]/haendler/catering","page");
    revalidatePath("/[locale]/team/haendler","page");
    revalidatePath("/[locale]/profil","page");
    return {status:"ok"};
  } catch { return {status:"error"}; }
}
