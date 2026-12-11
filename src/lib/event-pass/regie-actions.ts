"use server";

import { revalidatePath } from "next/cache";
import { getMyProfile } from "@/lib/auth";
import { hasServiceKey, serviceClient } from "@/lib/service";
import { configuredVisitEvent } from "./physical-visit";
import { passConfigured } from "./data";
import { parseRegieSchedule, regieFields, type RegieForm, type RegieStatus } from "./regie-model";

async function admin() {
  const profile = await getMyProfile();
  return Boolean(hasServiceKey() && profile?.nickname && profile.role === "admin");
}

function updatePages() {
  revalidatePath("/[locale]/team/messepass", "page");
  revalidatePath("/[locale]/messepass", "page");
}

export async function saveRegieSchedule(_: RegieStatus, form: FormData): Promise<RegieStatus> {
  if (!(await admin())) return "unavailable";
  const values = { date: String(form.get("date") ?? ""), ...Object.fromEntries(regieFields.map(key => [key, String(form.get(key) ?? "")])) } as RegieForm;
  const schedule = parseRegieSchedule(values);
  if (!schedule) return "times";
  const { data, error } = await serviceClient().rpc("event_pass_save_schedule", schedule);
  if (error || (data !== "ok" && data !== "locked" && data !== "times")) return "unavailable";
  if (data === "ok") updatePages();
  return data;
}

export async function setRegieLive(_: RegieStatus, form: FormData): Promise<RegieStatus> {
  if (!(await admin())) return "unavailable";
  const action = form.get("switch");
  if (action !== "on" && action !== "off") return "unavailable";
  if (action === "on" && (!passConfigured() || form.get("confirm") !== "yes" || !(await configuredVisitEvent()))) return "unavailable";
  const { data, error } = await serviceClient().rpc("event_pass_set_live", { p_enabled: action === "on" });
  if (error || (data !== "ok" && data !== "not_ready")) return "unavailable";
  if (data === "ok") updatePages();
  return data;
}
