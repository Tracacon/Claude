"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { UUID_PATTERN } from "@/lib/marketplace";
import { createClient } from "@/lib/supabase/server";

/** Team: Figur für den Monitor freigeben, ablehnen oder wieder herunternehmen */
export async function reviewMonitorFigure(fd: FormData) {
  await requireRole("team", "admin");
  const id = String(fd.get("id") ?? "");
  if (!UUID_PATTERN.test(id)) return;
  const supabase = await createClient();
  const { error } = await supabase.rpc("monitor_figure_review", { p_figure: id, p_approve: fd.get("approve") === "1" });
  if (error) console.error("monitor_figure_review", error.message);
  revalidatePath("/[locale]/team/monitorfiguren", "page");
}
