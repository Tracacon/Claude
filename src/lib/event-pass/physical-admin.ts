"use server";

import { revalidatePath } from "next/cache";
import { getMyProfile } from "@/lib/auth";
import { hasServiceKey, serviceClient } from "@/lib/service";
import { isUuid } from "./model";

export async function linkVisitEvent(_: string, form: FormData): Promise<"ok" | "locked" | "unavailable"> {
  const profile = await getMyProfile();
  if (!hasServiceKey() || profile?.role !== "admin" || !profile.nickname) return "unavailable";
  const event = form.get("event");
  if (typeof event !== "string" || !isUuid(event)) return "unavailable";
  const { data, error } = await serviceClient().rpc("event_pass_link_event", { p_event: event });
  if (error || (data !== "ok" && data !== "locked" && data !== "unavailable")) return "unavailable";
  if (data === "ok") {
    revalidatePath("/[locale]/team/messepass", "page");
    revalidatePath("/[locale]/messepass", "page");
  }
  return data;
}
