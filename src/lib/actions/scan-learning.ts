"use server";

import { revalidatePath } from "next/cache";
import { getMyProfile } from "@/lib/auth";
import { mapDbError } from "@/lib/db-errors";
import { createClient } from "@/lib/supabase/server";

/**
 * Zustimmung: Darf der Scanner aus meinen Fotos lernen? (Migration 20261211190000_scan_lernfotos.sql)
 * true = ja, false = nein, null = noch nicht gefragt.
 */
export async function getScanLearning(): Promise<boolean | null> {
  const profile = await getMyProfile();
  if (!profile?.nickname) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_scan_learning");
  return error || typeof data !== "boolean" ? null : data;
}

/** Zustimmen oder widerrufen (Widerruf: Fotos und gelernte Einträge werden beim nächsten nächtlichen Lauf gelöscht) */
export async function setScanLearning(allowed: boolean): Promise<{ ok: true } | { error: string }> {
  const profile = await getMyProfile();
  if (!profile?.nickname) return { error: "not_authenticated" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_scan_learning", { p_allowed: allowed === true });
  if (error) return { error: mapDbError(error) };
  revalidatePath("/[locale]/einstellungen/privatsphaere", "page");
  return { ok: true };
}

export type ScanLearningState = { ok?: boolean; error?: string };

/** Einstellungen → Privatsphäre: Schalter „Scanner aus meinen Fotos lernen lassen“ */
export async function updateScanLearning(_prev: ScanLearningState, formData: FormData): Promise<ScanLearningState> {
  const r = await setScanLearning(formData.get("scan_learning") === "on");
  return "error" in r ? { error: r.error } : { ok: true };
}
