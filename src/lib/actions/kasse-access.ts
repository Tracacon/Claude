"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { pushNotify } from "@/lib/push";
import { hasServiceKey, serviceClient } from "@/lib/service";
import { createClient } from "@/lib/supabase/server";
import type { KasseAccess } from "@/lib/kasse-access";

type Fail = { error: string };
const fail = (error: { code?: string } | null): Fail =>
  ({ error: error?.code === "PGRST202" ? "missing" : error?.code === "42501" ? "forbidden" : "unavailable" });

/** Zugang zur echten Tageskasse für das eigene Konto (20261226090000_kasse_zugang.sql) */
export async function kasseAccessStatus(event: string): Promise<KasseAccess | Fail> {
  if (!z.uuid().safeParse(event).success) return { error: "invalid" };
  const { data, error } = await (await createClient()).rpc("kasse_access_status", { p_event: event });
  return error || !data ? fail(error) : data as KasseAccess;
}

/** Teammitglied fragt an; alle Admins bekommen eine Benachrichtigung (auch aufs Handy, wenn eingerichtet) */
export async function kasseAccessRequest(event: string): Promise<KasseAccess | Fail> {
  if (!z.uuid().safeParse(event).success) return { error: "invalid" };
  const { data, error } = await (await createClient()).rpc("kasse_access_request", { p_event: event });
  if (error || !data) return fail(error);
  if ((data as KasseAccess).state === "pending" && hasServiceKey()) {
    const { data: admins } = await serviceClient().from("profiles").select("id").eq("role", "admin");
    pushNotify(...(admins ?? []).map((a: { id: string }) => a.id));
  }
  return data as KasseAccess;
}

export type KasseDecision = { status: "approved" | "denied" | "pending" | "unlocked" | "expired"; code: string | null; nickname: string; already?: boolean };

/** Admin gibt frei (Einmal-Passwort) oder lehnt ab */
export async function kasseAccessDecide(input: { id: string; approve: boolean }): Promise<KasseDecision | Fail> {
  const p = z.object({ id: z.uuid(), approve: z.boolean() }).safeParse(input);
  if (!p.success) return { error: "invalid" };
  const { data, error } = await (await createClient()).rpc("kasse_access_decide", { p_id: p.data.id, p_approve: p.data.approve });
  if (error || !data) return fail(error);
  const res = data as KasseDecision & { user?: string; error?: string };
  if (res.error) return { error: res.error };
  if (!res.already) pushNotify(res.user);
  revalidatePath("/[locale]/aktivitaet", "page");
  return { status: res.status, code: res.code ?? null, nickname: res.nickname, already: res.already };
}

/** Einmal-Passwort eingeben */
export async function kasseAccessUnlock(input: { event: string; code: string }): Promise<KasseAccess | (Fail & { left?: number })> {
  const p = z.object({ event: z.uuid(), code: z.string().trim().max(20) }).safeParse(input);
  if (!p.success) return { error: "wrong" };
  const { data, error } = await (await createClient()).rpc("kasse_access_unlock", { p_event: p.data.event, p_code: p.data.code });
  return error || !data ? fail(error) : data as KasseAccess | (Fail & { left?: number });
}
